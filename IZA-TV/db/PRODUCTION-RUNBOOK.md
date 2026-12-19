# IZA-TV production PostgreSQL runbook

**Status: preparation only. No production database is provisioned or modified by this runbook.**

This runbook applies only after the IZAKHONO-owned runtime and database service have been independently identified, approved and verified. IZA-TV must use a dedicated database and credentials. Never use KORA, YHVH, Allegro Vibez, Ubuntu Folk or the general DATA NODE SQLite catalogue as its data plane.

## 1. Pre-flight approval and identity

Record before any change:
- approved owned host/service asset ID, owner, region and service boundary;
- PostgreSQL provider/version, database name, private endpoint and network policy;
- backup retention, point-in-time recovery window and restore operator;
- encryption at rest/in transit, monitoring and alert destination;
- migration commit SHA and SHA-256 checksum;
- named migration operator and change window;
- dedicated IZA-TV runtime identity and secret-manager location.

Do not place credentials in Git, source files, chat, shell history, logs or command arguments. Use the host secret manager or a protected environment injection mechanism. Never create a paid external database or upgrade a subscription without explicit owner approval.

## 2. Provisioning boundaries

Create a database named for IZA-TV in the approved owned PostgreSQL service. Use a migration principal for schema changes and a separate application role for runtime access. The application role must be:
- NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS;
- not the database, schema or table owner;
- limited to the IZA-TV database and schema;
- granted only required table operations and sequence access (if sequences are added later).

The current migrations use UUID primary keys and do not create sequences. Migration 002 adds tenant-scoped iKhokha payment orders, verified payment events and term-based entitlements. Migration 003 adds the indexes required for rights-cleared catalogue queries. Migration 004 adds malware-scan, technical-QC and editorial evidence fields; existing media defaults remain pending and non-publishable. Apply privileges explicitly after reviewing the application queries. Avoid broad grants to PUBLIC.

Example role creation (run as a controlled database administrator; set the password through an interactive secure prompt or secret manager, not inline SQL):

```sql
CREATE ROLE iza_tv_app LOGIN
  NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE iza_tv TO iza_tv_app;
GRANT USAGE ON SCHEMA iza_tv TO iza_tv_app;
```

Do not grant table privileges until the runtime query inventory has been reviewed. Apply the migration using a separate migration principal with schema ownership. Insert the production tenant row only after the deployment authority has assigned and recorded its UUID.

## 3. Migration integrity and backup

From a protected deployment shell, with `DATABASE_URL` injected securely:

```sh
set -euo pipefail
sha256sum IZA-TV/db/migrations/001_iza_tv_tenant_data_plane.sql IZA-TV/db/migrations/002_iza_tv_commercial_ledger.sql IZA-TV/db/migrations/003_iza_tv_catalogue_index.sql IZA-TV/db/migrations/004_iza_tv_media_release_evidence.sql
pg_dump --format=custom --no-owner --file=iza-tv-pre-migration.dump "$DATABASE_URL"
pg_restore --list iza-tv-pre-migration.dump >/dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f IZA-TV/db/migrations/001_iza_tv_tenant_data_plane.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f IZA-TV/db/migrations/002_iza_tv_commercial_ledger.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \\
  -f IZA-TV/db/migrations/003_iza_tv_catalogue_index.sql\npsql "$DATABASE_URL" -v ON_ERROR_STOP=1 \\
  -f IZA-TV/db/migrations/004_iza_tv_media_release_evidence.sql
```

Store the checksum, backup ID, operator, UTC start/end, database version and migration result in the change record. The example assumes the protected environment supplies `DATABASE_URL`; do not echo it or print it in diagnostics.

## 4. Tenant runtime contract

The authenticated server middleware must derive the IZA-TV tenant UUID from verified server-side identity/brand assignment. For every transaction:
1. acquire a connection from the dedicated IZA-TV pool;
2. begin a transaction;
3. set `app.tenant_id` transaction-locally using parameterized `set_config('app.tenant_id', $1, true)`;
4. perform only tenant-scoped queries;
5. commit or roll back;
6. release the connection.

Never trust browser-supplied tenant IDs, brand IDs, object keys or channel IDs as authorization. Never reuse a privileged migration connection for application traffic. Do not share a connection pool with another brand.

## 5. Mandatory verification before runtime connection

Run the disposable PostgreSQL CI integration test and then an expanded production-equivalent negative suite under the actual non-owner runtime role. Verify:
- no tenant context returns no tenant rows and cannot write;
- tenant A cannot read, insert, update or delete tenant B records in every table;
- cross-tenant composite foreign-key references fail;
- pooled-connection reuse does not retain tenant context;
- role is not owner, superuser or BYPASSRLS;
- role cannot access another brand's database/schema or private object prefix;
- backup restore and point-in-time recovery are demonstrated;
- audit logs contain no credentials or sensitive playback tokens.

The PostgreSQL 17 CI integration seeds tenant A/B fixtures across all twelve tenant-owned tables and executes checks as the restricted non-owner application role. It verifies RLS and FORCE RLS configuration, deny-by-default reads, one-tenant-only visibility across all twelve tables, cross-tenant UPDATE and DELETE invisibility across all nine tables, and explicit cross-tenant INSERT rejection against all twelve tables. It also attempts a composite foreign-key reference using another tenant's media asset, verifies transaction-local tenant-scope reset and checks no superuser/BYPASSRLS privileges. This is disposable CI evidence only; repeat the negative suite against the dedicated production-equivalent database and pooled runtime before connection.

## 6. Rollback and recovery

Do not improvise destructive down-migrations. Before applying any schema change, take and validate a restorable backup. Prefer a forward corrective migration for additive or compatible changes. If a migration corrupts or makes the service unavailable, stop application writes, preserve logs/evidence, restore into an isolated recovery database, validate row counts and tenant isolation, and obtain approval before switching service endpoints. Never restore IZA-TV data over another brand's database.

## 7. Release evidence

Retain the approved change record, host/service identity, database version, migration checksum, redacted logs, role privilege report, CI run, expanded negative-test output, backup/restore evidence, monitoring checks and operator sign-off. Until these exist, database status remains **NOT PROVISIONED** and IZA-TV remains non-production.
