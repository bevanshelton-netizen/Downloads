# IZA-TV — OWNED MEDIA, SCHEDULING & CONTINUOUS PLAYOUT PLAN

**Status:** Architecture and implementation plan committed; no runtime, channel or public stream is represented as operational by this document.

## 1. Executive decision

Build IZA-TV on the IZAKHONO-owned infrastructure fabric first. Reuse the existing owned service contracts and software components where their roles fit:

- **IZAKHONO OBJECT NODE** — private media-object storage contract for masters, mezzanine files, thumbnails, captions, artwork and generated HLS segments.
- **IZAKHONO QUEUE NODE** — durable jobs, retries, leases, recurring schedules and dead-letter handling for ingest, validation, transcode orchestration, schedule publication and health checks.
- **IZAKHONO DATA NODE** — owned persistence option for operational metadata, subject to backup/restore and concurrency acceptance.
- **IZAKHONO NODE01 / runtime services** — execution and service orchestration, subject to a verified runtime binding and independent health evidence.
- **IZAKHONO EDGE NODE** — public TLS/routing and signed delivery boundary, subject to independent DNS/TLS and access-control acceptance.

These are existing repository components/contracts, not proof that each service is installed, online, capacity-tested or bound to production. Verify the actual owner runtime before connecting IZA-TV to any service.

## 2. Do not confuse the existing products

- The ALLEGRO VIBEZ Icecast/Liquidsoap stack is an audio-radio reference implementation. It is not an IZA-TV video playout engine.
- KORA's schedule/EPG editor is a schedule-management feature, not continuous 24/7 playout.
- KORA's existing OTT catalogue, home, search, entitlement, playback and EPG APIs are not approved as IZA-TV backends until tenant isolation is implemented and independently tested.
- The KORA Supabase project is a KORA production data environment, not an IZA-TV-owned database.
- Existing queue/scheduler code provides durable job execution; it does not itself encode video or maintain a broadcast stream.

No existing platform is to be advertised as a verified IZA-TV 24/7 channel until its full end-to-end broadcast path passes the acceptance gates below.

## 3. Target service topology

```
IZA-TV viewer apps / web player
        |
IZAKHONO EDGE — TLS, rate limits, signed playback URLs
        |
IZA-TV API — server-derived tenant identity and authorization
        |
IZA-TV DATA — catalogue, rights, channel, schedule, as-run, audit
        |
IZAKHONO OBJECT NODE — private source and packaged media
        |
IZA-TV MEDIA WORKERS — validate, transcode, package, QC
        |
IZA-TV PLAYOUT CONTROLLER — channel timeline and event state
        |
IZA-TV CONTINUOUS OUTPUT WORKERS — HLS live output
        |
EPG + health + as-run event pipeline
        |
IZAKHONO QUEUE NODE — durable work, retries, recovery, recurring jobs
```

The player is a consumer only. No browser tab, admin session or owner laptop may be required to keep a channel broadcasting.

## 4. IZA-TV tenant and data boundary

Use a dedicated tenant key: `iza-tv`. Derive tenant identity from the authenticated server-side application/service identity. Never trust a caller-supplied `tenant_id`, `brand_id`, channel ID or storage prefix as authorization.

Every tenant-owned record and object must be scoped, including:
- users, roles and service identities;
- catalogue items, episodes, collections and channel records;
- source media, renditions, thumbnails, captions and artwork;
- rights grants, territories, delivery modes and rights windows;
- schedules, playlist entries, ad pods and promos;
- playback sessions, signed tokens and entitlement decisions;
- jobs, retries, webhooks, as-run events and audit events;
- analytics, transactions, refunds and reconciliation.

Enforce scope at the API, database query/RLS policy, object-storage policy, queue worker, cache key, search index, playback token and analytics aggregation layers. Composite foreign keys must prevent a record belonging to another tenant from being referenced accidentally.

Cross-brand syndication is denied by default. Permit it only through an explicit rights grant that identifies source owner, recipient tenant, title/assets, territory, delivery modes, start/end time, commercial terms, signed agreement reference and revocation state. Syndication must create a recipient-scoped copy or immutable rights-scoped reference; it must not expose the source tenant's private records.

## 5. Media lifecycle

1. **Ingest:** accept an authorized upload or approved source; create a quarantined asset record and immutable provenance entry.
2. **Validate:** inspect container, codecs, duration, resolution, audio layout, captions, malware status and file integrity.
3. **Rights review:** require ownership/licence evidence, territory, permitted channels/platforms, term, music/public-performance permissions, performer releases, sponsor restrictions and age classification.
4. **Transcode:** generate agreed mezzanine and adaptive-bitrate renditions; preserve source checksums and tool/version metadata.
5. **Package:** produce HLS renditions and manifests; validate segment continuity, codecs, timestamps, audio/video sync and seekability.
6. **Editorial approval:** only approved, rights-cleared assets may become schedulable.
7. **Publish:** create versioned catalogue and schedule state.
8. **Expire/quarantine:** automatically remove expired assets from future schedules and revoke delivery authorization; retain audit evidence.
9. **Delete/retain:** follow contract, privacy, legal-hold and retention policies; never silently erase required rights or financial evidence.

Every asset must retain provenance: uploader/source, original filename, checksum, ingest time, transformation history, rights evidence reference, approval actor and current status.

## 6. 24/7 schedule and playout model

### Schedule entry types
- VOD programme or episode;
- approved live input;
- advertisement pod;
- channel promo / ident;
- interstitial;
- continuity slate;
- emergency holding message.

### Scheduler capabilities
- daily, weekly, recurring and date-specific schedules;
- fixed-time and duration-based entries;
- playlist loops and planned repeats;
- channel-local display timezone with UTC storage (default channel timezone: Africa/Johannesburg);
- drag/drop planning in the operator UI;
- draft, simulate, approve, publish and rollback states;
- schedule versioning and immutable operator audit;
- conflict detection for overlaps, gaps, missing media, duration drift, rights expiry, territory restrictions and unavailable live sources;
- preview of next 24/48/72 hours before publication.

### Continuous playout requirements
- The playout controller reads only a published, validated schedule version.
- A channel worker maintains an independent, continuous output process.
- At every transition, preflight the next item before switching.
- If the next item fails, move to a rights-cleared continuity slate or approved fallback playlist; never expose an unauthorized asset.
- If a live input fails, use an approved fallback and alert the operator.
- Recover after worker restart from the last committed playout checkpoint without replaying or skipping a schedule item incorrectly.
- Use idempotent transition IDs and durable event writes.
- Record planned and actual start/end, source, transition, fallback reason, worker identity, schedule version and operator intervention in the as-run log.
- Monitor output freshness, manifest availability, segment age, sequence progression, audio/video presence, clock drift and viewer delivery.
- Redundancy/failover must be tested before a broadcast-grade availability claim.

### EPG
Generate the EPG from the published schedule, not a manually maintained parallel list. Provide current/upcoming listings, synopsis, artwork, duration, genre, language, classification, premiere/repeat status and channel. Schedule corrections update future listings; historical as-run records remain immutable.

## 7. Job and event model

Use the owned queue service only after its installation, private authentication, persistence, retry and restore behaviour are verified. Suggested job types:

- `iza_tv.asset.ingest`
- `iza_tv.asset.validate`
- `iza_tv.asset.transcode`
- `iza_tv.asset.package_hls`
- `iza_tv.asset.qc`
- `iza_tv.schedule.preflight`
- `iza_tv.schedule.publish`
- `iza_tv.playout.preflight_next`
- `iza_tv.playout.health_check`
- `iza_tv.playout.recover_channel`
- `iza_tv.epg.regenerate`
- `iza_tv.rights.expiry_sweep`
- `iza_tv.as_run.flush`

Every job payload must include tenant ID, stable job ID, correlation ID, object references, schedule version where relevant, idempotency key, attempt policy and expiry. The worker must independently verify tenant scope and rights before acting. Queue names, object prefixes and job payload fields are not security boundaries by themselves.

## 8. Commercial and advertising controls

- iKhokha is the only approved payment gateway for IZA-TV.
- Do not use Stripe or PayFast.
- Payment success is not an entitlement until the verified iKhokha webhook, idempotency, reconciliation and entitlement transition all pass.
- Do not store card data.
- Advertising is limited to approved campaigns, creatives, rights, flight windows and channel rules.
- Log planned and actual ad delivery. Do not claim impressions or audience metrics without verified measurement.
- Do not mix creator, production-partner and IZA-TV platform revenue. Contracts, payer identity, invoices, costs and settlement records remain separate.
- No content may be monetized beyond the signed rights grant.

## 9. Security, privacy and reliability

- private source storage; signed, short-lived playback authorization;
- least-privilege service identities and key rotation;
- no service keys in browser code;
- rate limits and abuse protection at EDGE;
- encrypted transport and protected secrets;
- no silent analytics, behavioural profiling or advertising identifiers;
- operator MFA and role-based access;
- immutable audit trail for rights, schedule, playback and payment decisions;
- encrypted backups, documented restore and periodic restore drills;
- channel-level health alerts and operator escalation;
- capacity tests for concurrent viewers, transcode throughput, storage growth and egress before commercial scale claims.

## 10. Mandatory release gates

A stage is not passed by a green source-control check alone.

1. **Owned infrastructure verified:** runtime host binding, data/object/queue endpoints, storage capacity, private networking, secrets and service health independently verified.
2. **Tenant isolation proven:** automated negative tests demonstrate IZA-TV cannot read, search, mutate, play, download, schedule or infer any KORA/other-tenant data; repeat tests for caches, workers, storage, analytics and admin roles.
3. **Rights gate proven:** expired, unlicensed, territory-blocked and wrong-delivery-mode content is denied at catalogue, schedule, playback and CDN/object delivery.
4. **Media QC proven:** representative video/audio/caption files ingest, transcode and package correctly.
5. **24/7 continuity proven:** a sustained soak test covers normal transitions, worker restart, missing media, failed live source, queue outage, storage interruption, clock drift and recovery. Capture evidence and as-run reconciliation.
6. **Playback proven:** signed authorization, expiry, revocation, concurrent devices and mobile/browser playback tested.
7. **Commercial gate proven:** iKhokha test-to-live path, signed webhook, idempotency, refunds, reconciliation and entitlement tested.
8. **Recovery proven:** restore database, objects, queue state, channel configuration and schedule; demonstrate rollback.
9. **Public route proven:** independently verify DNS, TLS, health, manifest and actual media segments from outside the owner network.
10. **Launch approval:** only after all relevant gates have named evidence and an accountable operator.

## 11. Current verified repository position

- Owned OBJECT NODE software and API documentation exist in the repository; production installation and storage capacity are not verified here.
- Owned QUEUE NODE software and scheduling primitives exist in the repository; production installation and playout-specific workers are not verified here.
- Owned DATA NODE software exists; it is a single-node SQLite service, not a verified high-availability broadcast database.
- ALLEGRO has an audio-radio Docker/Liquidsoap/Icecast reference stack; it is not a video FAST-channel engine and is not proof of an active stream.
- KORA has schedule/EPG and OTT features, but its broadcast automation blueprint explicitly describes continuous 24/7 playout as a capability still to build. Its project-specific Supabase configuration belongs to KORA.
- NODE01's manifest describes software identity and component roles; it does not prove the current execution host is online or that these services are running.

## 12. Immediate build sequence

1. Verify NODE01 runtime binding and owned DATA, OBJECT, QUEUE and EDGE service health.
2. Implement IZA-TV isolated catalogue/rights/channel/schedule/as-run schema and row/object/queue scoping.
3. Build tenant-negative security tests before any KORA adapter or shared control plane is considered.
4. Build media ingest, validation, transcode and HLS packaging workers.
5. Build schedule editor, preflight/simulation, EPG and playout controller.
6. Build continuous output worker, continuity fallback, monitoring and as-run ledger.
7. Connect the cinematic viewer to IZA-TV APIs and signed HLS playback.
8. Complete iKhokha, backup/restore, soak, security and public-route acceptance.

**Release truth:** IZA-TV viewer shell is built but not connected. Catalogue, video playout, 24/7 channels, live TV, payments and public launch remain unverified/not operational until their specific acceptance evidence is recorded.
