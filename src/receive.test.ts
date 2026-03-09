import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomAddress, extractLinks } from "./receive.js";
import type { ReceivedEmail } from "./types.js";

describe("randomAddress", () => {
  it("generates an address with the configured domain", () => {
    const addr = randomAddress({
      domain: "test.example.com",
      s3Bucket: "bucket",
    });

    expect(addr).toMatch(/^test-[a-f0-9]{16}@test\.example\.com$/);
  });

  it("generates unique addresses", () => {
    const config = { domain: "test.example.com", s3Bucket: "bucket" };
    const addr1 = randomAddress(config);
    const addr2 = randomAddress(config);
    expect(addr1).not.toBe(addr2);
  });
});

describe("extractLinks", () => {
  it("extracts links from HTML", () => {
    const email: ReceivedEmail = {
      s3Key: "test",
      from: "noreply@example.com",
      to: ["user@test.com"],
      subject: "Confirm",
      text: "",
      html: '<a href="https://example.com/confirm?token=abc123">Click here</a>',
      raw: "",
      receivedAt: new Date(),
    };

    const links = extractLinks(email);
    expect(links).toEqual(["https://example.com/confirm?token=abc123"]);
  });

  it("decodes HTML entities in links", () => {
    const email: ReceivedEmail = {
      s3Key: "test",
      from: "noreply@example.com",
      to: ["user@test.com"],
      subject: "Confirm",
      text: "",
      html: '<a href="https://example.com/confirm?token=abc&amp;redirect=home&amp;type=signup">Click</a>',
      raw: "",
      receivedAt: new Date(),
    };

    const links = extractLinks(email);
    expect(links).toEqual([
      "https://example.com/confirm?token=abc&redirect=home&type=signup",
    ]);
  });

  it("extracts multiple links", () => {
    const email: ReceivedEmail = {
      s3Key: "test",
      from: "noreply@example.com",
      to: ["user@test.com"],
      subject: "Welcome",
      text: "",
      html: `
        <a href="https://example.com/confirm">Confirm</a>
        <a href="https://example.com/unsubscribe">Unsubscribe</a>
      `,
      raw: "",
      receivedAt: new Date(),
    };

    const links = extractLinks(email);
    expect(links).toHaveLength(2);
    expect(links[0]).toBe("https://example.com/confirm");
    expect(links[1]).toBe("https://example.com/unsubscribe");
  });

  it("returns empty array for plain text emails", () => {
    const email: ReceivedEmail = {
      s3Key: "test",
      from: "noreply@example.com",
      to: ["user@test.com"],
      subject: "Hello",
      text: "No links here",
      html: "",
      raw: "",
      receivedAt: new Date(),
    };

    const links = extractLinks(email);
    expect(links).toEqual([]);
  });
});

describe("waitForEmail", () => {
  it("throws on timeout with descriptive message", async () => {
    // Mock S3 client to return empty results
    vi.mock("@aws-sdk/client-s3", () => {
      const mockSend = vi.fn().mockResolvedValue({ Contents: [] });
      return {
        S3Client: vi.fn().mockImplementation(() => ({ send: mockSend })),
        ListObjectsV2Command: vi.fn(),
        GetObjectCommand: vi.fn(),
        DeleteObjectCommand: vi.fn(),
      };
    });

    // Re-import to pick up mocks
    const { waitForEmail } = await import("./receive.js");

    await expect(
      waitForEmail(
        { domain: "test.com", s3Bucket: "bucket" },
        { to: "user@test.com", timeout: 100, interval: 50 }
      )
    ).rejects.toThrow('Timed out after 100ms waiting for email to "user@test.com"');
  });
});
