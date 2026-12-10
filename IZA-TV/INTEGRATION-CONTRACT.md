# IZA-TV Shared-Service Integration Contract

**Status:** Contract baseline; no service is connected by this document.  
**Authority:** IZA-TV tenant and brand identity remain independent.  
**Payment rule:** iKhokha only. Do not route IZA-TV customer payments through KORA's PayFast adapter.

## 1. Integration decision

IZA-TV may reuse neutral media infrastructure (transcoding, packaging, storage, CDN, playback telemetry, scheduler primitives) after technical and security acceptance. It must not consume another brand's customer catalogue, playback entitlement, payments, agreements or analytics as if those records belonged to IZA-TV.

## 2. Existing KORA integration audit

The inspected KORA service currently exposes:
- `GET /api/ott/catalog`: returns active starter channels and programmes.
- `GET /api/ott/home`: queries published productions, published episodes, active live channels and authenticated watch history.
- `GET /api/ott/search`: searches productions, episodes and active channels.
- `POST /api/ott/playback`: authorises playback using KORA entitlement and device rules.
- `GET /api/broadcast/guide`: returns the KORA EPG guide.

The inspected production and channel schema/API paths do not currently demonstrate mandatory `tenant_id` / `brand_id` scoping on every read and playback decision. The KORA home/search endpoints return brand-agnostic published catalogue rows, and playback resolves KORA subscription state. Therefore IZA-TV must not call these endpoints for public content until tenant isolation is implemented, independently tested and reviewed.

The KORA application also contains a PayFast adapter. That adapter is not approved for IZA-TV. IZA-TV must use the IZAKHONO payment engine's iKhokha integration only, after product-specific merchant, webhook, refund and reconciliation checks.

## 3. Required IZA-TV API boundary

All public requests must be resolved under the authenticated service identity and explicit tenant:
- `GET /api/iza-tv/v1/catalog` — published items where `brand_id=iza-tv`, current rights are cleared, and the requested territory/delivery mode is allowed.
- `GET /api/iza-tv/v1/search?q=` — same tenant, publication and rights filters as catalogue.
- `GET /api/iza-tv/v1/channels` — IZA-TV channels only; expose an on-air state only from independent output health.
- `GET /api/iza-tv/v1/guide?channel=` — published schedule plus truthful current/next state; reconcile with as-run records.
- `POST /api/iza-tv/v1/playback/authorize` — re-check identity, entitlement, territory, rights window, device and content state server-side; return short-lived signed playback access only when all checks pass.
- `GET /api/iza-tv/v1/health` — dependency/health state without exposing secrets or private identifiers.

No endpoint accepts a caller-supplied brand ID as authority. Tenant context comes from server-side credentials/verified claims and is checked on every query and mutation.

## 4. Required data controls

- Every catalogue, channel, schedule, asset, rights, entitlement, transaction, audit and analytics record carries immutable `tenant_id` and `brand_id`.
- Every relation validates that parent and child rows belong to the same tenant and brand.
- Row-level security and server-side queries enforce the same boundary; client filtering is never the security control.
- Service-role keys remain server-side; public catalogue responses expose only approved metadata and asset URLs.
- Cross-brand syndication is a separate rights-granted copy/reference with a signed agreement, permitted territories, delivery modes and term. It never silently changes ownership.
- KORA, YHVH Gospel TV, Allegro and Ubuntu Folk retain separate identities, catalogues, agreements, customers and revenue records.
- Search indexes, caches, CDN keys and playback tokens include tenant/brand scope to prevent cross-tenant cache leakage.

## 5. Catalogue publication gate

An item is discoverable only when:
1. publication_status is `published`;
2. rights.status is `cleared`;
3. current time is within the documented rights window;
4. requested territory and delivery mode are allowed;
5. artwork and playback assets have recorded provenance and unexpired permissions;
6. moderation/editorial approval is complete;
7. age classification and language metadata are present where applicable.

Use the JSON Schema in `catalog-item.schema.json` as the normalized IZA-TV catalogue boundary. It is a contract, not proof that a database or endpoint exists.

## 6. Payment boundary

- iKhokha is the only approved payment gateway for IZA-TV.
- Do not add Stripe or PayFast.
- Do not collect card data in the IZA-TV viewer.
- Server-side payment intents, webhook signature verification, idempotency, refund handling and settlement reconciliation must be completed in the shared IZAKHONO payment engine.
- IZA-TV commercial ledgers and reporting remain tenant-separated from KORA and all other brands.

## 7. Release blockers

Integration is blocked until:
- a verified IZAKHONO-owned runtime and data service are identified and health-checked;
- tenant/brand isolation exists in the selected storage and service layer;
- cross-tenant negative tests prove KORA users cannot access IZA-TV records and vice versa;
- rights/territory/time-window checks are enforced server-side;
- playback manifests are signed, short-lived and protected;
- iKhokha-specific payment, refund and reconciliation gates pass;
- backups, restore, rollback and independent public-route checks pass.

Until these gates pass, the viewer must remain an honest front-end shell with catalogue and playback unavailable states.
