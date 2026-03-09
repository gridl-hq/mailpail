/**
 * Configuration for mailpail.
 */
export interface MailpailConfig {
  /** The domain to receive emails on, e.g. "test.example.com" */
  domain: string;

  /** S3 bucket name where SES deposits emails */
  s3Bucket: string;

  /** S3 key prefix for emails (default: "mailpail/") */
  s3Prefix?: string;

  /** AWS region for SES and S3 (default: "us-east-1") */
  awsRegion?: string;

  /** SES receipt rule set name (default: "mailpail") */
  ruleSetName?: string;

  /** SES receipt rule name (default: "mailpail-to-s3") */
  ruleName?: string;
}

/** A parsed email received by mailpail. */
export interface ReceivedEmail {
  /** S3 object key */
  s3Key: string;

  /** Sender address */
  from: string;

  /** Recipient address(es) */
  to: string[];

  /** Email subject */
  subject: string;

  /** Plain text body */
  text: string;

  /** HTML body */
  html: string;

  /** Raw email source (MIME) */
  raw: string;

  /** When the S3 object was created */
  receivedAt: Date;
}

/** Options for waiting for an email. */
export interface WaitOptions {
  /** Recipient address to filter by */
  to: string;

  /** Maximum time to wait in ms (default: 30000) */
  timeout?: number;

  /** Polling interval in ms (default: 1000) */
  interval?: number;

  /** Optional subject substring to match */
  subject?: string;

  /** Only consider emails after this date */
  after?: Date;
}

/** Status of the mailpail infrastructure setup. */
export interface SetupStatus {
  domainVerified: boolean;
  ruleSetExists: boolean;
  ruleSetActive: boolean;
  ruleExists: boolean;
  s3BucketAccessible: boolean;
}
