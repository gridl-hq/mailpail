import type { MailpailConfig } from "./types.js";

export interface ResolvedConfig {
  domain: string;
  s3Bucket: string;
  s3Prefix: string;
  awsRegion: string;
  ruleSetName: string;
  ruleName: string;
}

/**
 * Fill in defaults for optional config fields.
 */
export function resolveConfig(config: MailpailConfig): ResolvedConfig {
  if (!config.domain) throw new Error("mailpail: domain is required");
  if (!config.s3Bucket) throw new Error("mailpail: s3Bucket is required");

  return {
    domain: config.domain,
    s3Bucket: config.s3Bucket,
    s3Prefix: config.s3Prefix ?? "mailpail/",
    awsRegion: config.awsRegion ?? "us-east-1",
    ruleSetName: config.ruleSetName ?? "mailpail",
    ruleName: config.ruleName ?? "mailpail-to-s3",
  };
}
