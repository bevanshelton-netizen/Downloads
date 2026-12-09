# IZA-TV media pipeline and EPG foundation

## Owned-first integration findings

The repository contains reusable IZAKHONO-owned service APIs:

- OBJECT NODE: private service-key API, named buckets, object PUT/GET/HEAD/DELETE, SHA-256 content addressing, ETag and disk-backed storage.
- QUEUE NODE: durable named queues, scheduled jobs, leases, retries, idempotency keys and dead-letter handling.
- DATA NODE: owned operational event/data service; not used for media bytes.
- Existing KORA video direct-upload/finalize routes depend on KORA creator ownership and Cloudflare/mock providers. They are not an IZA-TV ingestion API and must not be reused across brands.
- Existing KORA broadcast engine documents EPG/stream state patterns, but KORA channels and schedules remain separate.

## Implemented source in this PR

`services/media-pipeline.mjs` adds server-side adapters for the existing OBJECT NODE and QUEUE NODE HTTP contracts. It validates IZA-TV authenticated tenant context, bounds source size and media type, stores a private source object, checks returned SHA-256 and byte count, then enqueues an idempotent processing job containing only the source reference and processing stages.

`services/epg.mjs` builds deterministic tenant-scoped UTC EPG data and XMLTV output from published schedule entries. It rejects channel/tenant mismatches, invalid windows, unpublished entries and overlapping programmes.

## Explicitly not implemented or verified

This is an integration contract and source implementation, not a running media worker. It does not yet probe containers, perform malware scanning, transcode renditions, package HLS/DASH, validate codecs/segments, publish a playback manifest, run a supervised 24/7 channel process, or monitor stream continuity. The current bounded in-process ingest helper is for server-side controlled uploads; a production large-file/resumable upload protocol remains a separate requirement.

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

The object and queue credentials are server-only secrets. Never send service keys to browser clients or put them in job payloads. Queue payloads carry tenant, asset and object references, not media bytes or signed public URLs. Every worker query and write must include the IZA-TV tenant identity. Shared KORA/YHVH/Allegro/Ubuntu datasets and customer identities are out of scope.


## Leased worker and HLS packaging implementation

The next source layer is now present:

- `services/media-worker.mjs` implements the QUEUE NODE lease/ack/fail contract, source-object retrieval, SHA-256 and byte-count verification, tenant/asset output-prefix enforcement, private rendition upload, rights re-check before catalogue commit, and ACK only after the injected catalogue persistence adapter succeeds.
- `services/ffmpeg-processor.mjs` invokes installed `ffprobe` and `ffmpeg` binaries without a shell, validates video presence and duration, creates a 1280×720 H.264/AAC HLS VOD rendition, checks the playlist ENDLIST, segment references and durations, and returns private package objects for upload.
- Worker tests use injected adapters and do not claim that ffmpeg, the worker process, or production dependencies are installed.

The worker requires an explicit tenant-aware `rightsCheck` and `recordAsset` database adapter. It marks output `processed-private` and `publishable: false`; publication is deliberately a separate rights/editorial release decision. If metadata persistence fails, the queue job is not ACKed.

## Runtime prerequisites still outstanding

Install and pin compatible ffmpeg/ffprobe builds on an IZAKHONO-owned worker runtime; provide private OBJECT NODE and QUEUE NODE credentials; apply and test the dedicated IZA-TV database migration; implement the tenant-aware catalogue persistence adapter; provision scratch-disk capacity and job concurrency limits; configure monitoring, backups and restore drills; and perform real sample-file, segment, playback and failover acceptance. No production worker is claimed running.


The worker module also exposes a sequential supervised poll loop with graceful abort handling and infrastructure-error backoff. The queue lease is capped at the owned QUEUE NODE's one-hour maximum; the FFmpeg processor timeout is bounded below that lease. Production supervision, lease-expiry monitoring and runtime deployment remain required.
