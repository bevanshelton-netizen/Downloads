# IZA-TV — 24/7 Broadcast Acceptance

**Purpose:** Define the evidence required before any IZA-TV channel may be described as continuously operational.

A configured schedule, a READY web deployment, an active stream URL or an EPG listing is not proof of continuous playout.

## Required tests

1. **Unattended operation:** Run for at least 72 continuous hours without human operator intervention or an interactive admin session.
2. **VOD continuity:** Complete at least 20 consecutive VOD transitions with no unplanned dead air.
3. **Live insertion:** Switch from scheduled VOD to an authorised live source and return to schedule.
4. **Source loss:** Interrupt the live source deliberately; confirm approved fallback output and recovery.
5. **Worker restart:** Restart the playout worker; confirm it resumes from a deterministic state without duplicate or skipped programme accounting.
6. **Empty schedule:** Confirm the channel emits approved continuity/filler rather than silence or a broken manifest.
7. **EPG accuracy:** Compare published EPG with actual as-run logs and identify deviations.
8. **Rights enforcement:** Block a title outside its territory, time window or permitted delivery mode.
9. **Ad integrity:** Only approved and funded campaigns may enter an ad pod; record actual playout.
10. **Playback:** Test HLS/DASH playback on supported web and mobile devices under normal and constrained networks.
11. **Monitoring:** Trigger alerts for stalled output, missing source, schedule gap, encoder failure and abnormal playback.
12. **Failover:** Demonstrate recovery through a separate healthy runtime/output path.
13. **Security:** Verify access control, protected source assets, signed playback access and audit records.
14. **Recovery:** Restore configuration and required metadata from backup and demonstrate rollback.
15. **Cost control:** Record compute, storage, transcoding, egress, CDN, DRM and monitoring costs under a representative workload.

## Evidence to retain

- test start/end timestamps and timezone;
- channel and runtime identifiers;
- schedule revision;
- as-run output log;
- health probe results;
- player/device test results;
- failure injection and recovery results;
- rights and ad-decision audit records;
- backup/restore evidence;
- cost report and operator sign-off.

## Status labels

- SCHEDULE_CONFIGURED: schedule data exists.
- PLAYOUT_TESTING: a playout runtime is being tested.
- CONTINUOUS_72H_PASSED: unattended 72-hour test passed.
- 24_7_OPERATION_VERIFIED: all applicable acceptance tests passed and ongoing monitoring is active.
- DEGRADED: channel output or a critical dependency is impaired.
- OFFLINE: no accepted output.

Never convert a schedule or deployment status into a broadcast availability claim.


## Release gates and evidence standard

### Gate A — owned runtime and service readiness
Identify the actual IZAKHONO-owned production host by stable asset ID, owner, region, OS and service manager. Verify NODE01's runtime binding, CPU/RAM/disk/network capacity, clock sync, restart policy and service isolation. Independently verify OBJECT NODE, QUEUE NODE, DATA NODE and EDGE NODE health, authentication, backup and restore. A NODE01 architecture invariant is not proof that a runtime is online. If owned capacity is inadequate, document a reversible external option for explicit approval; do not deploy or incur hosting cost silently.

### Gate B — dedicated database and tenant isolation
Provision a dedicated IZA-TV PostgreSQL database and a non-owner role without BYPASSRLS. Apply the migration and record its checksum. Derive tenant identity only from authenticated server-side context and set transaction-local scope. Execute live positive and negative RLS tests for every tenant-owned table, including pooled-connection reuse, cross-tenant read/write/delete and foreign-key reference attempts. Verify backup, point-in-time recovery and restore. Mock tests do not satisfy this gate.

### Gate C — real media and rights
Run malware scanning and real FFprobe/FFmpeg jobs on representative licensed media. Retain source checksums, provenance, technical QC, rendition metadata and player probe results. Validate all HLS playlists and segments, timestamps, sequence progression, audio/video sync and seekability. Confirm that private renditions cannot be published or played until editorial approval and a current territory/delivery/time rights grant are verified. Exercise expiry and revocation.

### Gate D — continuous playout and recovery
Connect a real supervised video-output engine through the documented adapter contract. Test schedule transitions, live insertion, source loss, worker restart, database/queue/object-store interruption, rights revocation, continuity fallback and operator override. Prove durable, idempotent as-run events. Independently probe the public HLS origin; a scheduler or EPG editor alone does not pass this gate.

### Gate E — 72-hour unattended soak
Run for 72 consecutive hours without human operator intervention or an interactive admin session. Collect independent heartbeat, manifest, segment freshness/sequence, audio/video, schedule-evidence freshness, rights-evidence freshness, player startup and playback-error probes. Include overnight and peak periods. Any unauthorized output, unexplained gap, unplanned interruption or missing evidence resets the soak window. A single HEALTHY watchdog observation is only an instantaneous assessment, never proof of 24/7 operation.

### Gate F — commercial and public launch
Verify licences, music/public-performance permissions, performer releases, classification, privacy, terms, complaints and takedown processes. Integrate IZA-TV's own customer/entitlement records and iKhokha only. Test server-verified payment confirmation, webhook idempotency, refunds, reconciliation and access revocation. Test public routes, supported devices, accessibility, signed playback, abuse controls and incident response. Obtain explicit owner sign-off.

For every gate retain owner, UTC timestamps, environment, commit SHA, service versions, commands/results, redacted logs, exceptions, remediation and sign-off in an immutable, tenant-scoped evidence bundle. Until every applicable gate is passed, keep the PR draft and do not claim a public channel or 24/7 service.
