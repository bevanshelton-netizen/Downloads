# IZA-TV isolated data plane — application and verification

## Scope

This migration and policy module are an IZA-TV-only implementation package. They are not connected to a live database and must not be applied to KORA's database or any other tenant's production database.

## Files

- `db/migrations/001_iza_tv_tenant_data_plane.sql` — core PostgreSQL tables, composite tenant keys, tenant registry and row-level security.
- `db/migrations/002_iza_tv_commercial_ledger.sql` — tenant-isolated iKhokha payment orders, verified provider events and term-based entitlements.
- `db/migrations/003_iza_tv_catalogue_index.sql` — indexes for rights-cleared public catalogue filtering and keyset pagination.\n- `db/migrations/004_iza_tv_media_release_evidence.sql` — explicit malware-scan, technical-QC and editorial evidence fields; defaults keep existing assets pending and non-publishable.
- `db/tests/tenant-rls.integration.sql` — disposable PostgreSQL integration test using a restricted runtime role.
- `services/policy.mjs` — authenticated tenant context, rights-window checks, schedule validation and deterministic playout transition identity.
- `services/playback-gate.mjs` — fail-closed VOD playback authorization; signed URL creation occurs only after tenant, publication, processing/QC/editorial, manifest scope, fresh output probe and rights checks.
- `services/playback-service.mjs` — database-backed VOD composition with tenant-bound catalogue/asset/rights reads, independent HLS inspection and a second authorization read immediately before signing.
- `services/viewer-api.mjs` — framework-neutral GET-only viewer API boundary for rights-filtered catalogue and authenticated playback routes.
- `services/playback-gate.test.mjs` — playback authorization negative tests.
- `services/postgres-store.mjs` — dedicated PostgreSQL adapter with transaction-local tenant scope and source-hash-bound private asset persistence.
- `services/postgres-store.test.mjs` — transaction ordering, rollback, connection release and tenant-bound metadata tests.
- `services/ikhokha-payments.mjs` and `services/ikhokha-checkout.mjs` — server-side payment link, signed callback and checkout orchestration.
- `services/catalogue-store.mjs` — tenant-bound public catalogue reader that filters publication, media readiness and current territory/delivery rights.
- `services/payment-store.mjs` — idempotent tenant-scoped payment ledger and entitlement activation.
- `services/catalogue-store.mjs` — tenant-bound public catalogue queries, keyset pagination and current rights filtering.
- `services/catalogue-publisher.mjs` — audited publication transaction requiring processed media, source-hash-matched clean malware scan, technical-QC evidence, editorial reviewer evidence and current territory/delivery rights.\n- `services/media-release.mjs` — fail-closed validation of security scan, technical QC and editorial approval evidence.
- `services/*payment*.test.mjs` — mocked signing, callback, checkout and ledger transition tests.
- `services/*.test.mjs` — Node built-in policy, media worker, pipeline, EPG and packaging tests.

## Database prerequisites

1. Provision a dedicated IZAKHONO-owned PostgreSQL database for IZA-TV.
2. Confirm backup, restore, private network access, encryption and monitoring.
3. Create a dedicated runtime role such as `iza_tv_app`; it must not own the schema/tables and must not have `BYPASSRLS`.
4. Grant only the minimum required schema/table privileges to that role. Do not grant access to other brands' schemas.
5. Apply migrations `001_iza_tv_tenant_data_plane.sql`, `002_iza_tv_commercial_ledger.sql`, `003_iza_tv_catalogue_index.sql` and `004_iza_tv_media_release_evidence.sql` in order as a controlled migration principal.
6. Insert the IZA-TV tenant registry row with the UUID selected by the deployment authority and slug `iza-tv`.
7. Set `app.tenant_id` only in trusted server middleware after verifying the authenticated service/user and brand assignment. Use transaction-local configuration (`SET LOCAL` / `set_config(..., true)`) so pooled connections cannot retain a previous request's tenant.
8. Never accept tenant ID, object prefix, channel scope or brand ID from browser request JSON as an authorization decision.

## Run policy tests

From the repository root:

```sh
node --test IZA-TV/services/*.test.mjs
```

The automated tests exercise tenant, rights, schedule and playout logic, media worker and ingest adapters, HLS playlist/master validation, and mocked PostgreSQL transaction behaviour. They do not connect to a production PostgreSQL instance, prove production RLS enforcement, start a production worker or emit a stream. They do not prove object-store, queue, CDN or production playback isolation.

## PostgreSQL integration checks

The GitHub Actions workflow `.github/workflows/iza-tv-policy-tests.yml` starts a disposable PostgreSQL 17 service, applies all four migrations in order, and runs `IZA-TV/db/tests/tenant-rls.integration.sql` as a restricted non-owner role. It checks RLS/FORCE RLS on every tenant-owned table, tenant registry policy presence, deny-by-default access, tenant A/B isolation on the registry and channel fixtures, cross-tenant channel write rejection, transaction-local tenant context reset and the runtime role's lack of superuser/RLS-bypass privileges. This validates the migration against an ephemeral CI database only; it does not provision or certify the production database.

The integration test seeds tenant A/B fixtures across all twelve tenant-owned tables and executes the checks as the restricted non-owner application role. It verifies deny-by-default reads, one-tenant-only visibility on every table, cross-tenant UPDATE and DELETE invisibility on every table, and explicitly attempts cross-tenant INSERTs against all twelve tables. It also attempts a composite foreign-key reference to another tenant's media asset, verifies transaction-local scope reset and checks the runtime role's lack of superuser/RLS-bypass privileges. These checks run against a disposable PostgreSQL 17 CI service only; production credentials, pooled runtime connections, storage/queue/cache/CDN boundaries and live backup/restore remain separate release gates.

## Required database negative tests before integration

Run as the non-owner application role, never as a superuser or table owner:

- With no `app.tenant_id`, tenant-owned reads return no rows and writes are denied.
- With IZA-TV tenant A selected, a seeded tenant B row cannot be selected, updated, deleted or inserted under tenant B.
- A composite FK rejects an IZA-TV schedule referencing another tenant's channel, asset or schedule version.
- Changing `app.tenant_id` in one transaction does not leak into the next pooled transaction.
- The application role has no `BYPASSRLS`, schema ownership, superuser or unrestricted object-store credentials.
- Repeat negative tests against search, caches, queues, analytics, signed playback tokens, CDN/object URLs and admin tools.

## Publication and playback rule

A catalogue item or schedule entry is not publishable merely because its row exists. The application must call the rights policy with the actual tenant-owned asset, cleared agreement, active rights window, territory and requested delivery mode at publication and again immediately before playback. Rights expiry/revocation must invalidate cached authorizations and future schedule entries.

## Schedule and playout rule

The policy module rejects overlaps, gaps and entries whose rights callback fails. The scheduler must add channel timezone handling, UTC persistence, recurrence expansion, schedule version approval and a 24/48/72-hour simulation. A playout worker must preflight the next item, use only a pre-approved fallback slate/playlist, persist idempotent as-run events and recover from durable checkpoints.

## Release status

The migration and pure policy tests are source artifacts only. No database was provisioned, migration applied, test executed against production, media encoded, channel started or public endpoint verified by this commit. Production connection remains blocked until owned runtime and database health are independently confirmed.

## Media worker persistence adapter

The IZA-TV media worker can receive `recordAsset` as `store.recordProcessedAsset` from `createIzaTvPostgresStore({ pool })`. The adapter expects a dedicated PostgreSQL-compatible pool (for example, a separately provisioned `pg` Pool) supplied by the runtime; no database client dependency or credentials are bundled into this repository.

The authenticated tenant and asset identifiers must be UUIDs corresponding to rows already provisioned in `iza_tv.tenants` and `iza_tv.media_assets`. The media ingest boundary and queue worker enforce UUID identifiers. The worker validates the exact source key, positive byte count, tenant-bound rendition object paths and exact master-playlist key. Each write begins a transaction, sets `app.tenant_id` with transaction-local `set_config(..., true)`, and updates only the matching tenant, asset UUID and source SHA-256. A missing row or hash mismatch rolls back; the worker therefore cannot ACK the queue job after a failed metadata commit. Rendition metadata remains private and `publishable=false`.

The adapter does not provision PostgreSQL, create tenants/assets, apply migrations, run the required live RLS negative tests, or establish runtime credentials. Do not point it at the general DATA NODE SQLite database or any other brand's database.

## HLS rendition policy

The current FFmpeg source implementation creates a source-resolution-aware private H.264/AAC HLS VOD ladder with 360p, 720p and 1080p renditions only where the source supports them, plus a master playlist with bandwidth/resolution metadata. It forces aligned six-second keyframes and rejects packages whose segment counts or corresponding boundaries drift by more than 250 ms. The CI workflow installs real FFmpeg/FFprobe and runs a generated synthetic 720p fixture through the processor. This does not prove owner-runtime installation, licensed-content QC, storage upload or public playback. The worker validates ENDLIST, segment presence, tenant-bound object keys and duration consistency before upload. The synthetic fixture proves real codec execution in an ephemeral GitHub runner. It does not verify FFmpeg/FFprobe installation on the IZAKHONO-owned runtime, production-title QC, device playback or sustained output capacity.

## Schedule and as-run adapters

`createIzaTvPlayoutStore({ pool })` queries only published schedule versions for scheduled/on-air channels where the asset has passed QC and editorial approval and a cleared grant covers the entire entry window, territory and delivery mode. The query executes inside a transaction with transaction-local tenant scope.

As-run writes accept only the defined event types and use a caller-supplied deterministic UUID with `ON CONFLICT (tenant_id,id) DO NOTHING`. Repeated event IDs return the existing event, preventing duplicate ledger rows after retries.

`createLinearPlayoutTick(...)` is an orchestration/control-plane unit. It selects the current schedule entry, performs an immediate rights recheck, can request a tenant-bound continuity asset, invokes an injected output adapter with a stable idempotency key, and records the as-run event only after the output adapter confirms. No actual output adapter or continuous encoder is included. The module does not create a public live HLS stream.


## Database-backed playback composition

`services/playback-service.mjs` composes the dedicated tenant-scoped PostgreSQL reader with private HLS output inspection and `authorizeVODPlayback`. The configured IZA-TV tenant UUID is server-side configuration; the caller must supply a verified authenticated IZA-TV context matching that tenant. The service reads the catalogue item, linked asset and rights grants inside `store.withTenant`, then invokes an independent output-inspection adapter. Only after the inspection and the playback gate pass does it invoke the HTTPS URL signer.

The output-inspection adapter must verify the actual private master manifest and referenced segments, and return tenant/asset/manifest-bound evidence with a SHA-256, positive segment count and checked-at timestamp. Do not accept probe evidence from a browser or other untrusted caller. The signer must return a short-lived HTTPS URL. Both adapters are injected; production storage/CDN probing, signing, authentication and viewer wiring remain outstanding until independently verified.


## Viewer HTTP boundary

`services/viewer-api.mjs` defines a framework-neutral GET-only HTTP handler for `/api/iza-tv/catalogue` and `/api/iza-tv/playback/:slug`. The host application must mount the handler, supply a trusted viewer-authentication adapter, and pass tenant-bound catalogue and playback services. Catalogue responses are sourced only from the rights-filtered catalogue reader. Playback requires an authenticated IZA-TV context and returns a no-store response containing only the short-lived signed URL and expiry. The module is not a running web server and does not create public routes until mounted in a verified runtime.
