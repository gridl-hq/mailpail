# mailpail

Disposable email testing with AWS SES inbound + S3. No subscriptions, no rate limits, no third-party services to babysit.

## What it does

Point an MX record at AWS SES, and SES dumps incoming emails into S3. Your tests poll S3, parse the MIME, and extract confirmation links. Any address `@your-domain.com` works — no "create inbox" API calls needed.

```
Your app sends email to random-id@test.example.com
  → MX record routes to SES inbound
  → SES receipt rule dumps raw email to S3
  → Your test polls S3, parses MIME, extracts confirmation link
  → Test navigates to link, completes signup
```

## Why

- **No subscriptions**: Pure pay-per-use. Run 0 tests = pay $0.
- **No rate limits**: No 426 errors, no account quotas.
- **Infinite addresses**: Any address `@your-domain` works automatically.
- **Fast**: Emails appear in S3 within 1-5 seconds.
- **Cost**: ~$0.10 per 1,000 emails + pennies for S3.

## Prerequisites

- An AWS account with SES and S3 access
- A domain managed by any DNS provider (Cloudflare, Route 53, etc.)
- Node.js 18+

## Quick start

```bash
npm install mailpail
```

### 1. Set up infrastructure (~2 min)

```bash
npx mailpail setup --domain test.example.com --bucket my-email-bucket
```

This creates the SES receipt rule set, receipt rule, and S3 bucket policy. It prints two DNS records you need to add:

```
MX   test.example.com → 10 inbound-smtp.us-east-1.amazonaws.com
TXT  _amazonses.test.example.com → "verification-token-here"
```

### 2. Add DNS records

Add the MX and TXT records to your DNS provider. Verification usually takes a few minutes.

### 3. Check status

```bash
npx mailpail status --domain test.example.com --bucket my-email-bucket
```

### 4. Use in tests

```typescript
import { randomAddress, waitForEmail, extractLinks } from "mailpail";

const config = {
  domain: "test.example.com",
  s3Bucket: "my-email-bucket",
};

// Generate a unique throwaway address
const email = randomAddress(config);

// ... trigger your app to send an email to this address ...

// Wait for it to arrive (polls S3)
const received = await waitForEmail(config, {
  to: email,
  timeout: 30_000,
  subject: "Confirm", // optional filter
});

// Extract confirmation link
const links = extractLinks(received);
const confirmLink = links.find((l) => l.includes("/confirm"));
```

### Playwright example

```typescript
import { test, expect } from "@playwright/test";
import { randomAddress, waitForEmail, extractLinks } from "mailpail";

const mailpail = {
  domain: "test.example.com",
  s3Bucket: "my-email-bucket",
};

test("signup flow", async ({ page }) => {
  const email = randomAddress(mailpail);

  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Test1234!");
  await page.getByRole("button", { name: "Sign up" }).click();

  // Wait for confirmation email
  const received = await waitForEmail(mailpail, {
    to: email,
    subject: "Confirm",
    timeout: 30_000,
  });

  // Navigate to confirmation link
  const links = extractLinks(received);
  const confirmUrl = links.find((l) => l.includes("confirm"));
  await page.goto(confirmUrl!);

  await expect(page.getByText("Email confirmed")).toBeVisible();
});
```

## CLI

```bash
# Set up AWS infrastructure
mailpail setup --domain test.example.com --bucket my-bucket

# Check infrastructure status
mailpail status --domain test.example.com --bucket my-bucket

# List emails in S3
mailpail list --domain test.example.com --bucket my-bucket

# Generate a random address
mailpail random --domain test.example.com

# Delete all emails
mailpail purge --domain test.example.com --bucket my-bucket

# Tear down infrastructure
mailpail teardown --domain test.example.com --bucket my-bucket
```

Environment variables work too:

```bash
export MAILPAIL_DOMAIN=test.example.com
export MAILPAIL_BUCKET=my-email-bucket
export MAILPAIL_REGION=us-east-1

mailpail status  # no flags needed
```

## API

### `randomAddress(config): string`
Generate a unique disposable email address.

### `waitForEmail(config, options): Promise<ReceivedEmail>`
Poll S3 until an email matching the criteria arrives.

### `extractLinks(email): string[]`
Extract all `href` links from the email HTML, with HTML entity decoding.

### `listEmails(s3Client, bucket, prefix): Promise<ReceivedEmail[]>`
List all emails in the S3 prefix.

### `deleteEmail(config, s3Key): Promise<void>`
Delete a specific email from S3.

### `deleteAllEmails(config): Promise<number>`
Delete all emails. Returns count deleted.

### `setup(config): Promise<{ mxRecord, txtRecord }>`
Create SES receipt rule set, rule, and S3 bucket policy.

### `status(config): Promise<SetupStatus>`
Check if all infrastructure is properly configured.

### `teardown(config): Promise<void>`
Remove SES receipt rule set and rule.

## How it works

1. **MX record** routes `@your-domain` email to SES inbound (`inbound-smtp.<region>.amazonaws.com`)
2. **SES receipt rule** matches the domain and delivers raw MIME to S3
3. **S3 bucket policy** grants SES `PutObject` permission
4. **Your test code** polls S3 with `ListObjectsV2`, fetches new objects with `GetObject`, and parses MIME with `mailparser`

## License

MIT
