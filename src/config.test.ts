import { describe, it, expect } from "vitest";
import { resolveConfig } from "./config.js";

describe("resolveConfig", () => {
  it("fills in defaults for optional fields", () => {
    const cfg = resolveConfig({
      domain: "test.example.com",
      s3Bucket: "my-bucket",
    });

    expect(cfg.domain).toBe("test.example.com");
    expect(cfg.s3Bucket).toBe("my-bucket");
    expect(cfg.s3Prefix).toBe("mailpail/");
    expect(cfg.awsRegion).toBe("us-east-1");
    expect(cfg.ruleSetName).toBe("mailpail");
    expect(cfg.ruleName).toBe("mailpail-to-s3");
  });

  it("preserves explicit values", () => {
    const cfg = resolveConfig({
      domain: "mail.test.io",
      s3Bucket: "custom-bucket",
      s3Prefix: "emails/",
      awsRegion: "eu-west-1",
      ruleSetName: "custom-rules",
      ruleName: "custom-rule",
    });

    expect(cfg.domain).toBe("mail.test.io");
    expect(cfg.s3Bucket).toBe("custom-bucket");
    expect(cfg.s3Prefix).toBe("emails/");
    expect(cfg.awsRegion).toBe("eu-west-1");
    expect(cfg.ruleSetName).toBe("custom-rules");
    expect(cfg.ruleName).toBe("custom-rule");
  });

  it("throws if domain is missing", () => {
    expect(() =>
      resolveConfig({ domain: "", s3Bucket: "bucket" })
    ).toThrow("domain is required");
  });

  it("throws if s3Bucket is missing", () => {
    expect(() =>
      resolveConfig({ domain: "test.com", s3Bucket: "" })
    ).toThrow("s3Bucket is required");
  });
});
