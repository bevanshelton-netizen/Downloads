# IZAKHONO Credit Readiness Engine

An independent, model-agnostic service for assembling evidence-led funding-readiness profiles and transparent financial summaries.

## Scope

- Collects business profile metadata, evidence inventory and explicitly supplied financial inputs.
- Produces missing-evidence lists, evidence/verification coverage, indicative operating cashflow and explainable readiness indicators.
- Does **not** lend, broker credit, determine creditworthiness, calculate approval probability, or replace a lender's affordability and credit assessment.
- Does not ingest bureau data or use protected-class, demographic, behavioural or inferred personal data.

## API

- \`GET /healthz\` — private service health check
- \`POST /v1/profiles\` — create a profile
- \`GET /v1/profiles/:id\` — retrieve a profile owned by the authenticated user
- \`POST /v1/profiles/:id/assessment\` — generate an indicative readiness assessment
- \`DELETE /v1/profiles/:id\` — delete a profile owned by the authenticated user

All profile routes require a Bearer session issued by IZAKHONO AUTH NODE. Every request is revalidated against \`GET /v1/me\`; an active, email-verified user and the relevant permission are required. The default permissions are \`funding.profile.read\` and \`funding.profile.write\`. The AUTH NODE owner/admin may grant these permissions to the appropriate role using its existing admin endpoints.

## Persistent data protection

- SQLite provides durable local storage; WAL mode and full synchronous commits are enabled.
- Profile payloads are encrypted with AES-256-GCM before they are written to SQLite.
- The database directory is restricted to mode 0700 and the database file to mode 0600 where supported.
- A hash-linked audit ledger records profile creation, assessment and deletion without copying financial values or document contents into audit events.
- Each profile is scoped to the authenticated AUTH NODE user ID. Cross-user access returns 404.
- No document upload or raw document storage is implemented in this release.

Set these environment variables through the IZAKHONO secret-management boundary, never in source control:

- \`IZAKHONO_AUTH_NODE_URL\` — private AUTH NODE base URL
- \`CREDIT_READINESS_ENCRYPTION_KEY\` — base64 encoding of exactly 32 random bytes
- \`IZAKHONO_CREDIT_READINESS_DB\` — persistent database path
- \`CREDIT_READINESS_READ_PERMISSION\` — optional; defaults to \`funding.profile.read\`
- \`CREDIT_READINESS_WRITE_PERMISSION\` — optional; defaults to \`funding.profile.write\`

The encryption key must be backed up separately from the database and rotated only through a tested re-encryption procedure. Losing the key makes encrypted profile payloads unrecoverable. The SQLite volume must be mounted to persistent, encrypted infrastructure storage and included in backup/restore testing.

## Local verification

Requires Node.js 22.13+.

\`\`\`sh
npm test
npm start
\`\`\`

The service binds to 127.0.0.1 by default and is intended to sit behind authenticated IZAKHONO EDGE routing. Do not expose the service directly to the public internet.

## Alpha limitations and release gates

- This is source-controlled software, not a public or production deployment.
- No real customer or personal financial data may be entered until AUTH NODE, FORTRESS, encrypted infrastructure storage, secrets delivery, backups, restore, audit retention, security review and legal/privacy review are independently verified.
- SQLite encryption applies to profile payload fields; database metadata such as profile IDs, owner IDs and timestamps is not encrypted by this application layer. Use encrypted infrastructure volumes as an additional control.
- The audit hash chain is tamper-evident, not a substitute for a separately protected central audit service.
- No document upload, OCR, external credit-bureau integration, automated credit decision, lender submission or approval prediction is included.
- Figures are user-supplied and must be reconciled to source documents by an authorised reviewer.
- A lender or authorised credit provider must conduct its own lawful assessment.
