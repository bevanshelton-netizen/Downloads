# IZA-TV — Entertainment Network

**Owner:** IZAKHONO AFRICA (PTY) LTD  
**Product:** IZA-TV  
**Positioning:** African-origin, globally distributed film, television, music and streaming network  
**Status:** FOUNDATION / BUILD IN PROGRESS — NOT PUBLICLY LAUNCHED

## Mission

Build IZA-TV as a full entertainment and media business: a premium OTT destination, original-content studio, film and television distributor, music/video destination, linear television network and international licensing operation.

The benchmark is the breadth of the Eros entertainment model, not a copy of Eros's protected content, trademarks, software, designs or proprietary implementation.

## Product promise

**Africa. Our Stories. Our Screens. Our World.**

IZA-TV brings together:
- Films and feature-length entertainment
- Original series and episodic programming
- Documentaries and factual entertainment
- Reality, comedy, drama and family programming
- Music videos, performances and music-led programming
- Live events and premieres
- Linear channels and 24/7 scheduled viewing
- Internationally licensed content, subject to rights

## Important brand boundaries

IZA-TV is a distinct IZAKHONO entertainment brand. It does not absorb or rename KORA Network / KORA TV, YHVH Gospel TV, Allegro Vibez / Allegro Studios, Ubuntu Folk Creativity Economics of South Africa NPC, or any independent creator, producer, broadcaster or rights-holder.

These platforms may provide separately governed services, distribution relationships or technical adapters under written and auditable arrangements. Their catalogues, customers, contracts, revenue and editorial identities remain separate unless expressly licensed.

## Owned-first infrastructure

Use the existing IZAKHONO infrastructure and reusable platform services first. Do not duplicate scheduling, media ingestion, OTT playback, identity, entitlements, payments, analytics or security when an existing component is suitable.

NODE01 is IZAKHONO's software-defined infrastructure role. Its operational capability is established through service health, isolation, resilience and production acceptance evidence.

External hosting and media delivery may remain as reversible adapters or resilience paths. Do not promote any route as live until it passes the portfolio's independent verification gates.

## Existing assets found during initial audit

| Existing asset | Evidence found | IZA-TV treatment |
|---|---|---|
| `izakhono-ott` Vercel project | Latest deployment READY, but project metadata says `live=false`; inspected deployment contains one static `src/index.html` landing page titled `PRIME — Africa to the World`, with no video/HLS player code in that source | Not a verified OTT service or IZA-TV frontend; preserve as an existing candidate asset, but do not route IZA-TV viewers to it |
| `izakhono-media-engine` Vercel project | Latest deployment READY, but project metadata says `live=false`; deployed API source is KORA Creator Studio shot-list generation (KORA TV ident, presenter intro, creator montage), not FFmpeg/FFprobe, transcoding or HLS packaging | KORA-branded service; do not reuse as IZA-TV media processing. Build an independent IZA-TV adapter or a neutral shared engine with explicit tenant isolation and written service boundaries |
| VIDEONOMY | Latest deployment record READY; linked to Downloads repo | Inspect video platform and owned-runtime gates |
| KORA OTT application | Existing catalogue, search, home and playback API routes; device roadmap | Reuse suitable neutral OTT contracts; preserve KORA brand boundary |
| KORA Master Control | Existing channel and schedule editor | Reuse or extend shared scheduling capability; current editor is not itself a 24/7 playout engine |
| KORA TV / KORA LIVE | Channel schema, source routing and live-session state package | Reuse vendor-neutral patterns/adapters where technically suitable |
| YHVH Gospel Engine | Separate daily schedule JSON and Gospel TV operations plan | Keep YHVH brand, editorial policy and rights separate; integrate only through an approved adapter |

A READY Vercel deployment is not proof of a working video stream or a public launch. Source inspection of the current `izakhono-ott` deployment found only a single static PRIME landing page (no player/HLS implementation); source inspection of `izakhono-media-engine` found a KORA Creator Studio shot-list API, not a transcoding engine. These are not production OTT/video services for IZA-TV and must not be treated as such. The existing KORA schedule editor is a programme/EPG administration surface; it must not be described as autonomous 24/7 playout until a separate runtime demonstrates continuous output, transitions, fallback and monitoring.

## Viewer experience implementation

A first IZA-TV-branded responsive viewer shell now exists at `IZA-TV/viewer/` (`index.html`, `viewer.css`, `viewer.js`). It provides the public-facing navigation, cinematic editorial hero, discovery categories, catalogue empty states, Live TV/EPG status surfaces, music section, responsive mobile navigation and search interaction. It is a front-end foundation only: it does not yet authenticate viewers, fetch the KORA catalogue, authorise playback, show licensed titles, process payments or emit a live channel. Catalogue and channel areas intentionally show preparation states instead of fabricated content or 24/7 claims. The viewer must connect only through a brand/tenant-isolated API adapter after the existing shared OTT services pass the audit and cross-tenant access tests. A separate fail-closed VOD playback authorization gate is now present at `services/playback-gate.mjs`; it checks authenticated IZA-TV tenant scope, catalogue publication, media processing/QC/editorial approval, tenant-bound HLS manifest, fresh independent output evidence, current territory/delivery rights, and only then requests a short-lived HTTPS signed URL. It remains source-level and is not yet wired to a production database, signed-object service or player. A concrete `services/ffmpeg-hls-processor.mjs` adapter now implements the media-worker processor contract: it runs FFprobe and FFmpeg with argv-only process invocation (`shell: false`), timeouts, output bounds, abort handling, private temporary workspaces, source video/duration validation and tenant/asset scope checks. It packages a source-resolution-aware H.264/AAC HLS VOD ladder (360p, 720p and 1080p variants only where the source supports them) into private variant playlists, MPEG-TS segments and a bandwidth/resolution-labelled master playlist for the existing worker's package validator. The CI workflow installs FFmpeg/FFprobe and runs a generated synthetic 720p fixture through the real processor, checking both variants, playlists, segments and the master manifest; separate mocked tests cover process safety and failure paths. This proves the processor can package a generated CI fixture, not that the owned NODE01 runtime is online, production media has been processed, or any licensed title is ready. Production execution, resource quotas at host level, real-file QC, storage upload and playback integration remain release gates.

## Owned media and 24/7 playout plan

See [OWNED-MEDIA-AND-24-7-PLAYOUT-PLAN.md](OWNED-MEDIA-AND-24-7-PLAYOUT-PLAN.md). It maps IZA-TV onto the existing IZAKHONO OBJECT, DATA, QUEUE, NODE01 and EDGE components, defines the isolated tenant boundary, media lifecycle, continuous scheduler/playout model, EPG, as-run records, iKhokha-only commercial boundary and release acceptance gates.

The OBJECT NODE adapter now supports bucket-scoped service credentials. IZA-TV's media worker must receive only a dedicated `iza-tv-media` bucket key; the global object-administration key is not a worker credential. The adapter and self-test enforce this separation in CI, including denial of global-key bypass, bucket administration and cross-bucket access. QUEUE NODE now also supports queue-scoped credentials: IZA-TV must receive only the dedicated `iza-tv-media` queue key, not the global queue-administration key. Both owned-node boundaries are exercised by the IZA-TV CI workflow. This does not provision the bucket or establish production storage availability. Repository inspection confirms reusable owned service software exists, but does not prove that the owner runtime is currently online or that object, data, queue, edge or media workers are installed and healthy. The ALLEGRO VIBEZ Icecast/Liquidsoap stack is audio-radio only; it is not a video FAST-channel engine. KORA's schedule editor is not a 24/7 playout engine. Do not connect KORA catalogue, customer, entitlement, playback or payment records to IZA-TV without independently tested tenant isolation.

## Isolated data and policy foundation

A dedicated IZA-TV PostgreSQL schema migration and server-side policy module have been added under `IZA-TV/db/` and `IZA-TV/services/`. The schema uses tenant-scoped composite keys and row-level security; policy primitives enforce authenticated IZA-TV context, rights-window/territory/delivery-mode checks, schedule gap/overlap validation and deterministic playout transition IDs. A Node test suite and GitHub Actions workflow are included. **147 tests passed, 0 failed** on the verified media-release evidence revision. [View the 147-test + PostgreSQL 17 integration run](https://github.com/bevanshelton-netizen/Downloads/actions/runs/50450270501). The [NODE01 architecture invariant also passed](https://github.com/bevanshelton-netizen/Downloads/actions/runs/50450270524). Coverage includes tenant policy, rights, schedules, UUID-validated media ingest, leased worker, rights recheck, no-ACK-on-database-failure, tenant object-path defence, adaptive HLS master playlist validation, UTC/XMLTV EPG, PostgreSQL transaction behaviour, published rights-cleared schedule reads, idempotent as-run ledger, linear playout transition coordination, and broadcast-watchdog checks for stale/future heartbeat, output, schedule and rights evidence. The playback-gate and media-release evidence tests are included in the 147-test result. The same CI run also passed the OBJECT NODE bucket-scoped and QUEUE NODE queue-scoped credential self-tests. These are source artifacts only: the migration has not been applied and the database role has not been provisioned. See [database deployment and negative-test runbook](db/README.md).

## iKhokha payment and entitlement foundation

The server-side iKhokha i Pay API adapter (`services/ikhokha-payments.mjs`), tenant-scoped checkout orchestrator (`services/ikhokha-checkout.mjs`) and idempotent payment/entitlement store (`services/payment-store.mjs`) now form the source integration. A tenant-bound public catalogue reader (`services/catalogue-store.mjs`) exposes only published, processed, QC-passed and editorially approved titles with current territory and delivery-mode rights. The audited publisher (`services/catalogue-publisher.mjs`) refuses publication unless the linked asset is ready and a current rights grant covers the selected territory and delivery mode. Migration `002_iza_tv_commercial_ledger.sql` adds RLS-protected payment orders, verified events and term entitlements. The flow verifies callback signatures, matches the order/paylink, checks provider status and exact amount, then creates access transactionally. The integration contract is documented in [PAYMENTS-AND-ENTITLEMENTS.md](PAYMENTS-AND-ENTITLEMENTS.md). No merchant credentials or production database are connected, and no live checkout is active. Automatic recurring billing is not claimed.

## First release objective

Deliver a real IZA-TV-branded web experience connected to a verified catalogue and playback path, with a separate operator control plane for content, rights, schedules and revenue. Start with web/mobile playback and one verified linear channel; expand device apps and channel count after operational acceptance.

## Build gates

1. Audit and map existing OTT, media, schedule, playout, storage, payment and security components.
2. Define IZA-TV tenant, catalogue, channel, rights and commercial boundaries.
3. Build the IZA-TV viewer experience on shared OTT services.
4. Add rights-aware CMS and media ingest.
5. Integrate the existing schedule service; implement or connect an independent continuous playout worker only where no verified engine exists.
6. Verify live, VOD, scheduled, failover and playback on real devices.
7. Add subscriptions, advertising and PPV using the approved IZAKHONO/iKhokha payment path where ready.
8. Publish only after legal, rights, security, infrastructure, operational and public-route gates pass.

## Non-negotiable release rule

No placeholder catalogue presented as licensed content, no fabricated audience or channel claims, no unauthorised stream URLs, no unlicensed music/film, and no claim of 24/7 operation without measured acceptance evidence.

## Media ingest and EPG foundation

The media pipeline now includes bounded private source ingest, UUID-aligned tenant/asset keys, SHA-256/size verification, idempotent processing jobs, a supervised worker source module, tenant-scoped PostgreSQL persistence and adaptive 360p/720p/1080p HLS VOD packaging source. Output remains private and not publishable. No KORA video upload route or KORA customer/creator data is reused. See [media pipeline and EPG documentation](MEDIA-PIPELINE-AND-EPG.md).

A deterministic tenant-scoped UTC EPG generator emits programme records and XMLTV for published schedule snapshots. The new media-pipeline and EPG unit tests run in the existing IZA-TV CI workflow. These components are not yet connected to the IZA-TV database or production services.

**Not yet accepted in production:** malware scanning, editorial QC automation, real-media FFmpeg/FFprobe execution, device playback probing, live EPG API, continuous channel output and verified 24/7 operation. Source-level media probing, adaptive HLS packaging, segment validation and supervised media-worker logic exist, but no real media has been processed on the owned runtime. OBJECT NODE and QUEUE NODE runtime health, capacity, backup/restore and service credentials remain unverified.


## Leased media worker and private HLS packaging

Added a QUEUE NODE lease/ack/fail worker, source hash verification, tenant/asset output isolation, rights checks before processing and metadata commit, and private HLS object upload. The FFmpeg processor uses installed `ffprobe`/`ffmpeg` binaries to probe and package a source-resolution-aware H.264/AAC HLS VOD ladder (up to 360p/720p/1080p), with independent variant playlists, bandwidth/resolution metadata, and playlist/segment validation. See [worker and pipeline details](MEDIA-PIPELINE-AND-EPG.md). These are authored source components: no worker runtime or encoder binaries are verified as installed, and catalogue persistence still requires the dedicated IZA-TV database adapter. Output remains private and non-publishable until separate rights/editorial release.


The worker includes a supervised sequential polling loop with graceful shutdown and bounded retry delay. Current overall CI verification is recorded in the 62-test run linked above.


## Dedicated PostgreSQL persistence adapter

A dedicated IZA-TV PostgreSQL adapter now provides transaction-scoped tenant context for private media metadata commits. It uses a separately supplied PostgreSQL pool, sets `app.tenant_id` locally inside each transaction, and updates only a pre-registered tenant/asset UUID whose source SHA-256 matches. Missing rows, mismatched hashes and database errors roll back; the media worker ACK remains after successful persistence only. The adapter does not use the general IZAKHONO DATA NODE because that current SQLite service is not tenant-scoped for catalogue records.

The migration now includes private processing state, master-playlist key, rendition manifest, probe metadata and processed timestamp fields. This remains code-only until a dedicated database, non-owner runtime role, migration and live RLS negative tests are provisioned and verified. See [database and persistence runbook](db/README.md).


### Current implementation boundary

The PostgreSQL adapter and adaptive HLS processor are source implementations with mocked/unit-test coverage. No dedicated PostgreSQL service has been provisioned or migrated; no live RLS negative tests have been executed; no FFmpeg/FFprobe binaries have been verified or run on NODE01; no real media has been transcoded; and no public playback origin or continuous 24/7 channel is connected. The worker remains a supervised process to be installed and verified on the owned runtime. The PR remains draft pending infrastructure and operational acceptance.


### Schedule, playout and as-run control foundation

The dedicated playout data adapter now reads only published schedule entries whose assets passed QC/editorial approval and whose rights grants cover the full entry window, territory and delivery mode. The as-run ledger writes tenant-scoped idempotent event IDs. A one-tick linear playout coordinator selects the current entry, rechecks rights immediately before handoff, requests an independently rights-cleared continuity asset when necessary, calls an injected output adapter, and records the event only after output confirmation.

This is a control-plane foundation, not a continuous video channel. The output adapter, continuity service, supervised channel process, live HLS segmenter/origin, monitoring and 72-hour broadcast soak test remain outstanding.


## Database-backed VOD playback composition — 2026-12-10

Added `services/playback-service.mjs` as the server-side composition layer between authenticated requests, the dedicated PostgreSQL tenant store, private HLS output inspection and the existing fail-closed playback gate. It accepts only a verified IZA-TV authentication context whose tenant matches the server-configured IZA-TV tenant; loads the catalogue item, linked media asset and rights grants inside a transaction-local tenant scope; independently inspects the private master manifest/output; and requests a short-lived HTTPS playback URL only after the policy gate accepts publication, processing/QC/editorial state, fresh output evidence and territory/delivery rights. The service never accepts caller-supplied tenant IDs or playback-probe evidence.

The inspection and signing adapters are injected contracts. They are not yet connected to a production object store, CDN, signer, authentication provider or viewer. The new tests verify the query/probe/sign ordering, cross-tenant rejection, missing-title rejection, malformed scope rejection and fail-closed behavior. CI must pass on the resulting PR head before this increment is treated as verified.


## Evidence-backed media release gate

Migration `004_iza_tv_media_release_evidence.sql` adds separate security-scan, technical-QC and editorial evidence records to each media asset. Existing records default to a pending scan and empty evidence, so they cannot silently qualify for publication. The catalogue publisher now requires a clean malware-scan result and technical-QC result tied to the exact source SHA-256, plus a timestamped editorial approval identifying the reviewer. Missing, mismatched, malformed or future-dated evidence fails closed. The pure validator and negative tests are in `services/media-release.mjs` and `services/media-release.test.mjs`.

This is an evidence contract and publication guard, not a claim that a malware scanner or human editorial-review service is connected. The scanner, QC execution, evidence storage and authenticated reviewer workflow still require adapters, operational verification and audit evidence before production use.
