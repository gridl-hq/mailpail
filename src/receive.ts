import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { simpleParser } from "mailparser";
import type { MailpailConfig, ReceivedEmail, WaitOptions } from "./types.js";
import { resolveConfig } from "./config.js";

/**
 * Wait for an email matching the given criteria.
 * Polls S3 until a matching email arrives or timeout is reached.
 */
export async function waitForEmail(
  config: MailpailConfig,
  options: WaitOptions
): Promise<ReceivedEmail> {
  const cfg = resolveConfig(config);
  const s3 = new S3Client({ region: cfg.awsRegion });
  const timeout = options.timeout ?? 30_000;
  const interval = options.interval ?? 1_000;
  const deadline = Date.now() + timeout;
  const after = options.after ?? new Date(Date.now() - 60_000); // default: last 60s

  while (Date.now() < deadline) {
    const emails = await listEmails(s3, cfg.s3Bucket, cfg.s3Prefix);

    for (const email of emails) {
      if (email.receivedAt < after) continue;

      const to = options.to.toLowerCase();
      const matchesTo = email.to.some((addr) => addr.toLowerCase() === to);
      if (!matchesTo) continue;

      if (options.subject) {
        if (!email.subject.includes(options.subject)) continue;
      }

      return email;
    }

    await sleep(interval);
  }

  throw new Error(
    `mailpail: Timed out after ${timeout}ms waiting for email to "${options.to}"${options.subject ? ` with subject containing "${options.subject}"` : ""}`
  );
}

/**
 * List all emails currently in the S3 prefix.
 */
export async function listEmails(
  s3: S3Client,
  bucket: string,
  prefix: string
): Promise<ReceivedEmail[]> {
  const normalizedPrefix = prefix.endsWith("/") ? prefix : prefix + "/";

  const listResult = await s3.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: normalizedPrefix,
    })
  );

  if (!listResult.Contents || listResult.Contents.length === 0) {
    return [];
  }

  const emails: ReceivedEmail[] = [];

  for (const obj of listResult.Contents) {
    if (!obj.Key || obj.Key === normalizedPrefix) continue;

    try {
      const email = await fetchAndParse(s3, bucket, obj.Key, obj.LastModified);
      emails.push(email);
    } catch {
      // skip unparseable objects
    }
  }

  return emails;
}

/**
 * Delete an email from S3 by its key.
 */
export async function deleteEmail(
  config: MailpailConfig,
  s3Key: string
): Promise<void> {
  const cfg = resolveConfig(config);
  const s3 = new S3Client({ region: cfg.awsRegion });
  await s3.send(
    new DeleteObjectCommand({
      Bucket: cfg.s3Bucket,
      Key: s3Key,
    })
  );
}

/**
 * Delete all emails in the S3 prefix.
 */
export async function deleteAllEmails(config: MailpailConfig): Promise<number> {
  const cfg = resolveConfig(config);
  const s3 = new S3Client({ region: cfg.awsRegion });
  const emails = await listEmails(s3, cfg.s3Bucket, cfg.s3Prefix);

  for (const email of emails) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: cfg.s3Bucket,
        Key: email.s3Key,
      })
    );
  }

  return emails.length;
}

/**
 * Generate a random email address for the configured domain.
 */
export function randomAddress(config: MailpailConfig): string {
  if (!config.domain) throw new Error("mailpail: domain is required");
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  return `test-${id}@${config.domain}`;
}

/**
 * Extract links from email HTML body.
 * Useful for finding confirmation/verification links.
 */
export function extractLinks(email: ReceivedEmail): string[] {
  const linkRegex = /href="([^"]+)"/gi;
  const links: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(email.html)) !== null) {
    // Decode HTML entities (e.g. &amp; → &)
    const decoded = match[1]
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"');
    links.push(decoded);
  }
  return links;
}

async function fetchAndParse(
  s3: S3Client,
  bucket: string,
  key: string,
  lastModified?: Date
): Promise<ReceivedEmail> {
  const getResult = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key })
  );

  const raw = await getResult.Body!.transformToString();
  const parsed = await simpleParser(raw);

  const from = typeof parsed.from?.text === "string" ? parsed.from.text : "";
  const toAddresses: string[] = [];
  if (parsed.to) {
    const toField = Array.isArray(parsed.to) ? parsed.to : [parsed.to];
    for (const addr of toField) {
      if ("text" in addr) {
        // Could contain multiple addresses comma-separated
        toAddresses.push(
          ...addr.text.split(",").map((a: string) => a.trim())
        );
      }
    }
  }

  return {
    s3Key: key,
    from,
    to: toAddresses,
    subject: parsed.subject ?? "",
    text: parsed.text ?? "",
    html: parsed.html || "",
    raw,
    receivedAt: lastModified ?? new Date(),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
