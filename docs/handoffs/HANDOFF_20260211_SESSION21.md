# Handoff — Session 21 — 2026-02-11

## What was done

Created the **mailpail** project from scratch — an open-source (MIT) library and CLI for disposable email testing using AWS SES inbound + S3. Replaces MailSlurp (which had rate limit / 426 errors and a monthly subscription).

### Files created

```
src/
  types.ts        — TypeScript interfaces (MailpailConfig, ReceivedEmail, WaitOptions, SetupStatus)
  config.ts       — Config resolver with defaults
  setup.ts        — AWS infrastructure setup/teardown (SES domain verify, receipt rule set, receipt rule, S3 bucket policy)
  receive.ts      — S3 polling, MIME parsing (mailparser), link extraction, random address generation
  cli.ts          — CLI entry point (setup, status, teardown, list, purge, random)
  index.ts        — Public API exports
  config.test.ts  — Config resolver tests (4 tests)
  receive.test.ts — Address generation, link extraction, timeout tests (7 tests)

docs/
  handoffs/       — This file
  checklists/     — Empty, ready for use

.gitignore        — Cleaned up for this project, ensures .claude/ and .secret/ are ignored
package.json      — npm package with bin entry for CLI
tsconfig.json     — ES2022, Node16 modules, strict
vitest.config.ts  — Test config
LICENSE           — MIT
README.md         — Full docs with API, CLI, Playwright example
```

### Test results

- **11 tests, all passing** (vitest)
- Config validation (4 tests)
- Random address generation (2 tests)
- Link extraction with HTML entity decoding (4 tests)
- Timeout behavior with mocked S3 (1 test)

### Architecture

```
Email sent to anything@test.example.com
  → MX record → SES inbound (us-east-1)
  → SES receipt rule → S3 bucket (raw MIME)
  → Test code polls S3 → mailparser → ReceivedEmail object
```

Key decisions:
- **SES + S3 only** — no Lambda, no SNS/SQS, no WorkMail. Minimum moving parts.
- **Pay-per-use** — ~$0.10/1000 emails. $0 when idle. No subscription to forget about.
- **Infinite addresses** — SES accepts all addresses for the verified domain. No "create inbox" step.
- **mailparser** for MIME — battle-tested library, handles multipart, attachments, encoding.

## What's next

### To use mailpail in flapjack-cloud

1. Run `npx mailpail setup --domain test.flapjack.foo --bucket flapjack-cloud-releases --prefix e2e-emails/`
2. Add DNS records (MX + TXT) in Cloudflare for `test.flapjack.foo`
3. Wait for domain verification (`npx mailpail status`)
4. Replace MailSlurp calls in `dashboard/e2e/signup-real.spec.ts` with mailpail
5. Remove `mailslurp-client` from dashboard devDependencies

### To publish to npm (optional, later)

1. `npm run build`
2. `npm publish`

### GitHub repo

Created as `AllyourbaseHQ/mailpail` (public, MIT).
