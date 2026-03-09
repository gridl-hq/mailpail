import {
  SESClient,
  VerifyDomainIdentityCommand,
  GetIdentityVerificationAttributesCommand,
  CreateReceiptRuleSetCommand,
  CreateReceiptRuleCommand,
  SetActiveReceiptRuleSetCommand,
  DescribeActiveReceiptRuleSetCommand,
  DescribeReceiptRuleCommand,
  DescribeReceiptRuleSetCommand,
  DeleteReceiptRuleCommand,
  DeleteReceiptRuleSetCommand,
} from "@aws-sdk/client-ses";
import {
  S3Client,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  GetBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import type { MailpailConfig, SetupStatus } from "./types.js";
import { resolveConfig } from "./config.js";

/**
 * Set up all AWS infrastructure needed for mailpail:
 * 1. Verify domain with SES
 * 2. Create receipt rule set + rule to deliver to S3
 * 3. Ensure S3 bucket policy allows SES to write
 *
 * NOTE: You must manually add the MX record and TXT (domain verification)
 * record to your DNS. This function prints the required records.
 */
export async function setup(config: MailpailConfig): Promise<{
  mxRecord: { name: string; value: string };
  txtRecord: { name: string; value: string };
}> {
  const cfg = resolveConfig(config);
  const ses = new SESClient({ region: cfg.awsRegion });
  const s3 = new S3Client({ region: cfg.awsRegion });

  // 1. Verify domain identity with SES
  console.log(`Verifying domain "${cfg.domain}" with SES...`);
  const verifyResult = await ses.send(
    new VerifyDomainIdentityCommand({ Domain: cfg.domain })
  );
  const verificationToken = verifyResult.VerificationToken!;

  const txtRecord = {
    name: `_amazonses.${cfg.domain}`,
    value: verificationToken,
  };
  const mxRecord = {
    name: cfg.domain,
    value: `10 inbound-smtp.${cfg.awsRegion}.amazonaws.com`,
  };

  console.log("\nDNS records required:");
  console.log(`  TXT  ${txtRecord.name} = "${txtRecord.value}"`);
  console.log(`  MX   ${mxRecord.name} = ${mxRecord.value}`);

  // 2. Create receipt rule set
  console.log(`\nCreating receipt rule set "${cfg.ruleSetName}"...`);
  try {
    await ses.send(
      new CreateReceiptRuleSetCommand({ RuleSetName: cfg.ruleSetName })
    );
  } catch (err: unknown) {
    if ((err as { name?: string }).name === "AlreadyExistsException") {
      console.log("  Rule set already exists, skipping.");
    } else {
      throw err;
    }
  }

  // 3. Activate the rule set
  console.log(`Activating receipt rule set "${cfg.ruleSetName}"...`);
  await ses.send(
    new SetActiveReceiptRuleSetCommand({ RuleSetName: cfg.ruleSetName })
  );

  // 4. Ensure S3 bucket policy allows SES writes (must be before receipt rule creation)
  console.log(`Ensuring S3 bucket policy on "${cfg.s3Bucket}"...`);
  await ensureSesS3Policy(s3, cfg.s3Bucket, cfg.awsRegion);

  // 5. Create receipt rule (SES validates S3 access, so bucket policy must exist first)
  const s3Prefix = cfg.s3Prefix.endsWith("/") ? cfg.s3Prefix : cfg.s3Prefix + "/";
  console.log(`Creating receipt rule "${cfg.ruleName}"...`);
  try {
    await ses.send(
      new CreateReceiptRuleCommand({
        RuleSetName: cfg.ruleSetName,
        Rule: {
          Name: cfg.ruleName,
          Enabled: true,
          Recipients: [cfg.domain],
          Actions: [
            {
              S3Action: {
                BucketName: cfg.s3Bucket,
                ObjectKeyPrefix: s3Prefix,
              },
            },
          ],
          ScanEnabled: true,
        },
      })
    );
  } catch (err: unknown) {
    if ((err as { name?: string }).name === "AlreadyExistsException") {
      console.log("  Receipt rule already exists, skipping.");
    } else {
      throw err;
    }
  }

  console.log("\nSetup complete!");
  console.log("Add the DNS records above, then run `mailpail status` to verify.\n");

  return { mxRecord, txtRecord };
}

/**
 * Check the status of mailpail infrastructure.
 */
export async function status(config: MailpailConfig): Promise<SetupStatus> {
  const cfg = resolveConfig(config);
  const ses = new SESClient({ region: cfg.awsRegion });
  const s3 = new S3Client({ region: cfg.awsRegion });

  const result: SetupStatus = {
    domainVerified: false,
    ruleSetExists: false,
    ruleSetActive: false,
    ruleExists: false,
    s3BucketAccessible: false,
  };

  // Check domain verification
  try {
    const attrs = await ses.send(
      new GetIdentityVerificationAttributesCommand({
        Identities: [cfg.domain],
      })
    );
    const status =
      attrs.VerificationAttributes?.[cfg.domain]?.VerificationStatus;
    result.domainVerified = status === "Success";
  } catch {
    // leave false
  }

  // Check rule set exists
  try {
    await ses.send(
      new DescribeReceiptRuleSetCommand({ RuleSetName: cfg.ruleSetName })
    );
    result.ruleSetExists = true;
  } catch {
    // leave false
  }

  // Check rule set is active
  try {
    const active = await ses.send(new DescribeActiveReceiptRuleSetCommand({}));
    result.ruleSetActive = active.Metadata?.Name === cfg.ruleSetName;
  } catch {
    // leave false
  }

  // Check rule exists
  try {
    await ses.send(
      new DescribeReceiptRuleCommand({
        RuleSetName: cfg.ruleSetName,
        RuleName: cfg.ruleName,
      })
    );
    result.ruleExists = true;
  } catch {
    // leave false
  }

  // Check S3 bucket access
  try {
    await s3.send(new HeadBucketCommand({ Bucket: cfg.s3Bucket }));
    result.s3BucketAccessible = true;
  } catch {
    // leave false
  }

  return result;
}

/**
 * Tear down all mailpail AWS infrastructure.
 */
export async function teardown(config: MailpailConfig): Promise<void> {
  const cfg = resolveConfig(config);
  const ses = new SESClient({ region: cfg.awsRegion });

  // Deactivate rule set (set active to none)
  console.log("Deactivating receipt rule set...");
  try {
    await ses.send(new SetActiveReceiptRuleSetCommand({}));
  } catch {
    // may already be inactive
  }

  // Delete rule
  console.log(`Deleting receipt rule "${cfg.ruleName}"...`);
  try {
    await ses.send(
      new DeleteReceiptRuleCommand({
        RuleSetName: cfg.ruleSetName,
        RuleName: cfg.ruleName,
      })
    );
  } catch {
    // may not exist
  }

  // Delete rule set
  console.log(`Deleting receipt rule set "${cfg.ruleSetName}"...`);
  try {
    await ses.send(
      new DeleteReceiptRuleSetCommand({ RuleSetName: cfg.ruleSetName })
    );
  } catch {
    // may not exist
  }

  console.log("Teardown complete. Remember to remove DNS records manually.");
}

/**
 * Add a statement to the S3 bucket policy allowing SES to PutObject.
 */
async function ensureSesS3Policy(
  s3: S3Client,
  bucket: string,
  region: string
): Promise<void> {
  const sesSid = "AllowSESPuts-mailpail";

  let existingPolicy: { Version: string; Statement: unknown[] } | undefined;
  try {
    const current = await s3.send(
      new GetBucketPolicyCommand({ Bucket: bucket })
    );
    if (current.Policy) {
      existingPolicy = JSON.parse(current.Policy);
    }
  } catch (err: unknown) {
    if ((err as { name?: string }).name !== "NoSuchBucketPolicy") {
      throw err;
    }
  }

  // Check if our statement already exists
  if (existingPolicy) {
    const hasStatement = existingPolicy.Statement.some(
      (s: unknown) => (s as { Sid?: string }).Sid === sesSid
    );
    if (hasStatement) {
      console.log("  S3 bucket policy already has SES statement, skipping.");
      return;
    }
  }

  const sesStatement = {
    Sid: sesSid,
    Effect: "Allow",
    Principal: { Service: "ses.amazonaws.com" },
    Action: "s3:PutObject",
    Resource: `arn:aws:s3:::${bucket}/*`,
    Condition: {
      StringEquals: {
        "AWS:SourceAccount": await getAccountId(region),
      },
    },
  };

  const policy = existingPolicy
    ? { ...existingPolicy, Statement: [...existingPolicy.Statement, sesStatement] }
    : { Version: "2012-10-17", Statement: [sesStatement] };

  await s3.send(
    new PutBucketPolicyCommand({
      Bucket: bucket,
      Policy: JSON.stringify(policy),
    })
  );
  console.log("  Added SES PutObject permission to bucket policy.");
}

async function getAccountId(region: string): Promise<string> {
  // Use STS to get account ID
  const { STSClient, GetCallerIdentityCommand } = await import(
    "@aws-sdk/client-sts"
  );
  const sts = new STSClient({ region });
  const identity = await sts.send(new GetCallerIdentityCommand({}));
  return identity.Account!;
}
