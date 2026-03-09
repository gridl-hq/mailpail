#!/usr/bin/env node

import { setup, status, teardown } from "./setup.js";
import { deleteAllEmails, listEmails, randomAddress } from "./receive.js";
import { resolveConfig } from "./config.js";
import type { MailpailConfig } from "./types.js";
import { S3Client } from "@aws-sdk/client-s3";

const USAGE = `
mailpail — Disposable email testing with AWS SES + S3

Usage:
  mailpail setup    --domain <domain> --bucket <bucket> [--region <region>] [--prefix <prefix>]
  mailpail status   --domain <domain> --bucket <bucket> [--region <region>]
  mailpail teardown --domain <domain> --bucket <bucket> [--region <region>]
  mailpail list     --domain <domain> --bucket <bucket> [--region <region>] [--prefix <prefix>]
  mailpail purge    --domain <domain> --bucket <bucket> [--region <region>] [--prefix <prefix>]
  mailpail random   --domain <domain>
  mailpail help

Environment variables (alternative to flags):
  MAILPAIL_DOMAIN   Email domain
  MAILPAIL_BUCKET   S3 bucket name
  MAILPAIL_REGION   AWS region (default: us-east-1)
  MAILPAIL_PREFIX   S3 key prefix (default: mailpail/)
`;

function parseArgs(args: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && i + 1 < args.length) {
      result[args[i].slice(2)] = args[i + 1];
      i++;
    }
  }
  return result;
}

function getConfig(flags: Record<string, string>): MailpailConfig {
  const domain = flags.domain || process.env.MAILPAIL_DOMAIN;
  const s3Bucket = flags.bucket || process.env.MAILPAIL_BUCKET;
  const awsRegion = flags.region || process.env.MAILPAIL_REGION;
  const s3Prefix = flags.prefix || process.env.MAILPAIL_PREFIX;

  if (!domain) {
    console.error("Error: --domain or MAILPAIL_DOMAIN is required");
    process.exit(1);
  }
  if (!s3Bucket) {
    console.error("Error: --bucket or MAILPAIL_BUCKET is required");
    process.exit(1);
  }

  return {
    domain,
    s3Bucket,
    ...(awsRegion && { awsRegion }),
    ...(s3Prefix && { s3Prefix }),
  };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === "help" || command === "--help") {
    console.log(USAGE);
    process.exit(0);
  }

  const flags = parseArgs(rest);
  const config = command === "random" ? { domain: flags.domain || process.env.MAILPAIL_DOMAIN || "", s3Bucket: "" } : getConfig(flags);

  switch (command) {
    case "setup": {
      const result = await setup(config);
      console.log("\nRequired DNS records:");
      console.log(`  MX   ${result.mxRecord.name} → ${result.mxRecord.value}`);
      console.log(`  TXT  ${result.txtRecord.name} → "${result.txtRecord.value}"`);
      break;
    }
    case "status": {
      const s = await status(config);
      console.log("Mailpail Status:");
      console.log(`  Domain verified:    ${s.domainVerified ? "YES" : "NO"}`);
      console.log(`  Rule set exists:    ${s.ruleSetExists ? "YES" : "NO"}`);
      console.log(`  Rule set active:    ${s.ruleSetActive ? "YES" : "NO"}`);
      console.log(`  Receipt rule:       ${s.ruleExists ? "YES" : "NO"}`);
      console.log(`  S3 bucket access:   ${s.s3BucketAccessible ? "YES" : "NO"}`);
      const allGood = Object.values(s).every(Boolean);
      console.log(`\n  ${allGood ? "All checks passed!" : "Some checks failed. Run 'mailpail setup' to fix."}`);
      process.exit(allGood ? 0 : 1);
      break;
    }
    case "teardown": {
      await teardown(config);
      break;
    }
    case "list": {
      const cfg = resolveConfig(config);
      const s3 = new S3Client({ region: cfg.awsRegion });
      const emails = await listEmails(s3, cfg.s3Bucket, cfg.s3Prefix);
      if (emails.length === 0) {
        console.log("No emails found.");
      } else {
        for (const email of emails) {
          console.log(`${email.receivedAt.toISOString()} | To: ${email.to.join(", ")} | Subject: ${email.subject}`);
        }
        console.log(`\n${emails.length} email(s) total.`);
      }
      break;
    }
    case "purge": {
      const count = await deleteAllEmails(config);
      console.log(`Deleted ${count} email(s).`);
      break;
    }
    case "random": {
      if (!config.domain) {
        console.error("Error: --domain or MAILPAIL_DOMAIN is required");
        process.exit(1);
      }
      console.log(randomAddress(config));
      break;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.log(USAGE);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
