# IZA-TV — Master Architecture

**Status:** Architecture baseline; implementation and operational acceptance remain in progress.

## 1. Architecture principle

Separate the viewer product, media data plane, business control plane and broadcast automation. Reuse IZAKHONO-owned capabilities first, with replaceable external adapters where required.

### Viewer product
- IZA-TV website and progressive web experience
- Android and iOS clients
- Android TV / Google TV and Fire TV
- Apple TV and supported Smart TV clients
- Accessibility, subtitles, language selection, profiles and parental controls

### Media data plane
1. Media ingest (upload, partner feed or live contribution)
2. Asset validation and technical QC
3. Transcoding / adaptive-bitrate rendition generation
4. Packaging for HLS and DASH
5. Content encryption / DRM where supported and contractually required
6. Origin storage and media manifests
7. CDN / edge delivery
8. Device player and playback telemetry

VOD and live inputs should converge on a common packaging, protection and delivery layer where practical. Use open, exportable media formats and keep the origin and CDN replaceable.

### Business control plane
- Identity, profiles and household/device management
- Catalogue, metadata, artwork, language and search
- Rights and territory entitlements
- Subscription, free/ad-supported, rental and event access
- Advertising decisioning and campaign approval
- Content moderation and age classification
- Creator / producer onboarding and agreements
- Royalties, partner shares and settlement reporting
- Customer support, refunds and complaints
- Aggregate analytics and quality-of-experience monitoring
- Audit logs, fraud controls and FORTRESS security policies

## 2. Broadcast and 24/7 channel plane

Use existing scheduling and channel-control services where suitable. A schedule editor or EPG alone is not a playout engine.

Required chain:
**Published schedule → playout worker → source selector → encoder/packager → origin → CDN → player**

Supported programme entries:
- VOD programme
- Live source / event contribution
- Scheduled advert pod
- Station ident / promo
- Continuity slate / filler
- Emergency or operator override

Required continuity behaviour:
- Start the next eligible programme at the intended time.
- Handle source interruption with a pre-approved fallback.
- Fill gaps with approved filler/continuity material.
- Recover after worker or encoder interruption.
- Keep a separate as-run log of what actually aired.
- Generate EPG from the published schedule and reconcile it against as-run records.
- Keep playout running without human operator intervention or an interactive admin session.

No channel is labelled 24/7 until the acceptance tests in BROADCAST-ACCEPTANCE.md pass.

## 3. Multi-brand and tenant isolation

IZA-TV is its own brand and catalogue. KORA, YHVH Gospel TV and other IZAKHONO ventures remain distinct brands.

Shared services must enforce:
- tenant_id and brand_id on content, channel, rights, user-facing metadata and commercial records;
- explicit cross-brand syndication rights and approval;
- separate editorial policies and channel identities;
- separate partner agreements, revenue ledger entries and settlement reports;
- no automatic content transfer or cross-brand publishing;
- least-privilege staff roles and auditable operator actions.

A shared platform service does not imply shared ownership of content or customer relationships.

## 4. Content rights and entitlement

Playback must be denied unless the viewer is entitled and the content is cleared for:
- requested territory;
- requested delivery mode (linear, VOD, catch-up, download, PPV);
- current date and time window;
- requested device/platform;
- language/audio/subtitle version where relevant;
- music, performer, underlying work and promotional rights.

Rights expiry must automatically remove content from future schedules and public discovery, while preserving lawful historical accounting records.

## 5. Monetisation

Support four distinct access models:
- AVOD: free viewing funded by approved advertising.
- SVOD: recurring subscription access.
- TVOD: rental or purchase of an individual title.
- FAST: free, ad-supported linear channels with an EPG.

PPV may be used for events and premieres. Sponsorship is a separately contracted commercial product and must not silently change editorial decisions.

Payments should extend the existing IZAKHONO payment engine and iKhokha adapter. Do not introduce Stripe or a duplicate payment ledger. Verify recurring-billing, refunds, webhooks, reconciliation and merchant terms before enabling paid access.

## 6. Security and privacy

- Server-side playback authorisation; no provider secrets in client applications.
- Signed, expiring playback access where supported.
- Encryption in transit and protected media storage.
- Role-based access, MFA for privileged accounts and auditable changes.
- Rights, moderation and safeguarding checks before publication.
- Data minimisation and transparent analytics.
- No silent cross-site tracking or sale of personal viewing data.
- FORTRESS security, incident and fraud controls.
- Backups, restore drills and tested rollback.

## 7. Reliability and observability

Monitor:
- channel on-air state and output continuity;
- source, encoder, packager, origin and CDN health;
- schedule drift and missing assets;
- playback start time, buffering and fatal player errors;
- ad break and sponsor delivery evidence;
- transcode queue age and failed jobs;
- rights-window violations;
- payment webhook and reconciliation health.

Use independent probes. The viewer app must never be the only monitor for its own availability.

## 8. Infrastructure topology

Primary authority: IZAKHONO-owned infrastructure fabric.

External services are allowed as reversible delivery, CDN, encoding or hosting adapters where needed for availability, capacity or time-to-market. Preserve verified external routes until the owned route passes DNS, TLS, EDGE, health, backup/restore, rollback and independent public checks.

NODE01 is a logical software-runtime identity. Its operational state is established by independent service-health and acceptance evidence.

## 9. Build sequence

- Stage A: inventory existing OTT, media, schedule, playout, database and player capabilities.
- Stage B: IZA-TV tenant/catalogue/rights model and viewer experience.
- Stage C: VOD ingest, QC, playback and entitlement.
- Stage D: schedule/EPG integration and one continuous linear channel.
- Stage E: AVOD/SVOD/TVOD/PPV monetisation and reporting.
- Stage F: mobile and television clients.
- Stage G: additional channels, international rights, distribution and scale.
