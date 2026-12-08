# IZA-TV — 24/7 Broadcast Acceptance

**Purpose:** Define the evidence required before any IZA-TV channel may be described as continuously operational.

A configured schedule, a READY web deployment, an active stream URL or an EPG listing is not proof of continuous playout.

## Required tests

1. **Unattended operation:** Run for at least 72 continuous hours without an admin browser session or owner laptop.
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
