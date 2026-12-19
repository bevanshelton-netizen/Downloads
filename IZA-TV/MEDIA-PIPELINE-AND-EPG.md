# IZA-TV media pipeline and EPG foundation

## Owned-first integration findings

The repository contains reusable IZAKHONO-owned service APIs:

- OBJECT NODE: private service-key API, named buckets, object PUT/GET/HEAD/DELETE, SHA-256 content addressing, ETag and disk-backed storage.
- QUEUE NODE: durable named queues, scheduled jobs, leases, retries, idempotency keys and dead-letter handling.
- DATA NODE: owned operational event/data service; not used for media bytes.
- Existing KORA video direct-upload/finalize routes depend on KORA creator ownership and Cloudflare/mock providers. They are not an IZA-TV ingestion API and must not be reused across brands.
- Existing KORA broadcast engine documents EPG/stream state patterns, but KORA channels and schedules remain separate.

## Implemented source in this PR

`services/media-pipeline.mjs` adds server-side adapters for the existing OBJECT NODE and QUEUE NODE HTTP contracts. It validates the authenticated IZA-TV tenant UUID and asset UUID (aligned with the PostgreSQL composite tenant keys), bounds source size and media type, stores a private source object, checks returned SHA-256 and byte count, then enqueues an idempotent processing job containing only the source reference and processing stages.

`services/epg.mjs` builds deterministic tenant-scoped UTC EPG data and XMLTV output from published schedule entries. It rejects channel/tenant mismatches, invalid windows, unpublished entries and overlapping programmes.

## Explicitly not implemented or verified

This is an integration contract and source implementation, not a running media worker. The source now includes ffprobe inspection and an adaptive HLS VOD packaging implementation with 360p, 720p and 1080p variants plus a validated master playlist. The actual binaries have not been installed or executed on owner infrastructure; malware scanning, editorial QC, DASH packaging, playback probing, public manifest delivery, continuous channel playout and stream monitoring remain outstanding. The current bounded in-process ingest helper is for server-side controlled uploads; a production large-file/resumable upload protocol remains a separate requirement.

No NODE01 runtime, OBJECT NODE capacity, QUEUE NODE health, storage backup, worker installation, HLS origin or public playback route is asserted as live. Never expose the private source bucket directly to viewers. The worker must re-check tenant scope and rights immediately before processing and again before publication.

## Production worker stages

1. Lease `iza-tv-media` job from QUEUE NODE.
2. Resolve the source object through authenticated OBJECT NODE service access; verify SHA-256.
3. Probe media container, streams, duration, dimensions, audio layout and codec support.
4. Run malware/content safety and editorial QC gates; record immutable audit evidence.
5. Transcode approved profiles with pinned encoder build and deterministic settings.
6. Package HLS with aligned segments, independent keyframe boundaries, master/media playlists and captions/audio tracks.
7. Validate every referenced segment, playlist, rendition, duration and encryption/key policy.
8. Persist rendition metadata and publish only after rights, territory, window, editorial and playback checks pass.
9. Emit idempotent as-run events; supervise restarts, dead-letter alerts and continuity fallback.
10. Verify playback externally from a non-owner network before any channel is marked verified.

## Security boundary

The IZAKHONO OBJECT NODE now supports per-bucket service credentials through `IZAKHONO_OBJECT_BUCKET_KEYS`. IZA-TV must use a dedicated key for the `iza-tv-media` bucket, supplied only to the IZA-TV media worker as its `OBJECT_NODE_SERVICE_KEY`. When a bucket-scoped key is configured, the global bucket-administration key cannot read, write, delete or list that bucket's objects. The global key is reserved for bucket administration and must not be injected into the IZA-TV worker. Create the bucket through the admin path only after storage quota and backup capacity are approved; no production bucket or secret is claimed provisioned. The QUEUE NODE now supports the same boundary through `IZAKHONO_QUEUE_KEYS`: IZA-TV must use a dedicated key for `iza-tv-media`, supplied only to its enqueue/worker processes. The global queue-administration key cannot enqueue, lease, acknowledge, fail, cancel or inspect that scoped queue. A queue-scoped key cannot read the global activity ledger or operate on another queue.

The object and queue credentials are server-only secrets. Never send service keys to browser clients or put them in job payloads. Queue payloads carry tenant, asset and object references, not media bytes or signed public URLs. Every worker query and write must include the IZA-TV tenant identity. Shared KORA/YHVH/Allegro/Ubuntu datasets and customer identities are out of scope.


## Leased worker and HLS packaging implementation

The next source layer is now present:

- `services/media-worker.mjs` implements the QUEUE NODE lease/ack/fail contract, source-object retrieval, SHA-256 and byte-count verification, tenant/asset output-prefix enforcement, private rendition upload, rights re-check before catalogue commit, and ACK only after the injected catalogue persistence adapter succeeds.
- `services/ffmpeg-processor.mjs` invokes installed `ffprobe` and `ffmpeg` binaries without a shell, validates video presence and duration, creates private 360p/720p/1080p H.264/AAC HLS VOD renditions, validates each playlist ENDLIST, segment references and durations, builds a bandwidth/resolution/codecs master playlist, and returns private package objects for upload.
- Worker tests use injected adapters and do not claim that ffmpeg, the worker process, or production dependencies are installed.

The worker requires an explicit tenant-aware `rightsCheck` and `recordAsset` database adapter. It validates tenant and asset UUIDs, verifies exact source object keys, confines output objects to the tenant/asset HLS prefix, rejects path traversal and requires the exact master-playlist key. It marks output `processed-private` and `publishable: false`; publication is deliberately a separate rights/editorial release decision. If metadata persistence fails, the queue job is not ACKed.

## Runtime prerequisites still outstanding

Install and pin compatible ffmpeg/ffprobe builds on an IZAKHONO-owned worker runtime; provide private OBJECT NODE and QUEUE NODE credentials; apply and test the dedicated IZA-TV database migration; implement the tenant-aware catalogue persistence adapter; provision scratch-disk capacity and job concurrency limits; configure monitoring, backups and restore drills; and perform real sample-file, segment, playback and failover acceptance. No production worker is claimed running.


The worker module also exposes a sequential supervised poll loop with graceful abort handling and infrastructure-error backoff. The queue lease is capped at the owned QUEUE NODE's one-hour maximum; the FFmpeg processor timeout is bounded below that lease. Production supervision, lease-expiry monitoring and runtime deployment remain required.


## UUID and adaptive-rendition alignment

The PostgreSQL schema uses UUID tenant and asset identifiers. Ingest now rejects non-UUID identifiers before writing to OBJECT NODE or enqueueing work, and the worker rejects malformed tenant/asset IDs and missing/invalid source byte counts. This closes the earlier mismatch between string-slug media keys and UUID database keys.

The FFmpeg source now produces a 360p/720p/1080p VOD ladder and a master HLS playlist containing bandwidth, resolution and codec attributes. Each rendition is independently packaged and checked before the worker uploads its objects to the private tenant/asset path. The master playlist remains private. Actual FFmpeg execution and device playback remain unverified until the binaries and runtime are installed on owned infrastructure.


## Tenant-scoped schedule reads and as-run ledger

`services/playout-store.mjs` adds a dedicated PostgreSQL adapter for published channel schedules. It sets transaction-local `app.tenant_id` and returns only schedule rows whose channel is scheduled/on-air, schedule version is published, asset has passed QC and editorial approval, and a cleared rights grant covers the full schedule window, territory and delivery mode.

The same adapter records `started`, `completed`, `failed`, `fallback`, `recovered` and `operator_override` events using tenant-scoped event UUIDs and `ON CONFLICT (tenant_id,id) DO NOTHING` idempotency. A repeated event ID returns the existing row instead of duplicating the as-run record.

## Linear playout transition coordinator

`services/linear-playout.mjs` adds a one-tick coordinator. It reads the currently active rights-cleared schedule entry, rechecks rights immediately before handoff, and otherwise asks an injected continuity provider for a tenant-bound, rights-cleared fallback asset. It validates the private master-playlist key, requires the injected output adapter to confirm the transition, then writes a deterministic UUID as-run event. The output adapter must support the supplied stable idempotency key; continuity sessions carry their own UUID identity.

This is a control-plane coordinator, not a continuous video output engine. It does not launch FFmpeg as a live encoder, create a live HLS playlist, maintain segment sequence numbers, run a channel supervisor or publish public streams. Those remain separate runtime and acceptance gates.
