import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBroadcastHealth } from "./broadcast-watchdog.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const channelId = "22222222-2222-4222-8222-222222222222";
const observedAt = "2026-12-09T12:00:00.000Z";

function healthyInput(overrides = {}) {
  return {
    tenantId,
    channelId,
    observedAt,
    workerHeartbeatAt: "2026-12-09T11:59:55.000Z",
    outputProbe: {
      tenantId, channelId, ok: true, manifestAvailable: true,
      segmentAt: "2026-12-09T11:59:58.000Z"
    },
    schedule: { tenantId, channelId, checkedAt: "2026-12-09T11:59:55.000Z", gapDetected: false, currentEntryPublished: true },
    rights: { tenantId, channelId, checkedAt: "2026-12-09T11:59:55.000Z", currentAssetCleared: true },
    ...overrides
  };
}

test("reports current channel health without claiming continuous operation", () => {
  const result = evaluateBroadcastHealth(healthyInput());
  assert.equal(result.state, "HEALTHY");
  assert.deepEqual(result.alerts, []);
  assert.equal(result.continuousOperationVerified, false);
});

test("degrades when worker heartbeat is stale", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    workerHeartbeatAt: "2026-12-09T11:58:00.000Z"
  }));
  assert.equal(result.state, "DEGRADED");
  assert.ok(result.alerts.includes("WORKER_HEARTBEAT_STALE"));
});

test("degrades when output is not independently confirmed", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    outputProbe: { tenantId, channelId, ok: false, manifestAvailable: false }
  }));
  assert.ok(result.alerts.includes("OUTPUT_NOT_CONFIRMED"));
  assert.ok(result.alerts.includes("HLS_MANIFEST_UNAVAILABLE"));
});

test("rejects cross-tenant or cross-channel probe evidence", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    outputProbe: {
      tenantId: "33333333-3333-4333-8333-333333333333",
      channelId, ok: true, manifestAvailable: true,
      segmentAt: "2026-12-09T11:59:58.000Z"
    }
  }));
  assert.ok(result.alerts.includes("OUTPUT_PROBE_SCOPE_MISMATCH"));
});

test("degrades for schedule gaps and rights failures", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    schedule: { tenantId, channelId, checkedAt: "2026-12-09T11:59:55.000Z", gapDetected: true, currentEntryPublished: true },
    rights: { tenantId, channelId, checkedAt: "2026-12-09T11:59:55.000Z", currentAssetCleared: false }
  }));
  assert.ok(result.alerts.includes("SCHEDULE_GAP_DETECTED"));
  assert.ok(result.alerts.includes("CURRENT_ASSET_RIGHTS_NOT_CLEARED"));
});

test("rejects invalid tenant scope and invalid observation time", () => {
  assert.throws(() => evaluateBroadcastHealth(healthyInput({ tenantId: "not-a-uuid" })),
    /BROADCAST_HEALTH_UUID_SCOPE_REQUIRED/);
  assert.throws(() => evaluateBroadcastHealth(healthyInput({ observedAt: "invalid" })),
    /BROADCAST_HEALTH_OBSERVATION_TIME_INVALID/);
});

test("never treats a healthy instant as proof of 24/7 operation", () => {
  const result = evaluateBroadcastHealth(healthyInput());
  assert.equal(result.continuousOperationVerified, false);
  assert.match(result.requiredAcceptance, /72-hour unattended/);
});

test("degrades when schedule or rights evidence is stale", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    schedule: { tenantId, channelId, checkedAt: "2026-12-09T11:58:00.000Z", gapDetected: false, currentEntryPublished: true },
    rights: { tenantId, channelId, checkedAt: "2026-12-09T11:58:00.000Z", currentAssetCleared: true }
  }));
  assert.ok(result.alerts.includes("SCHEDULE_EVIDENCE_STALE"));
  assert.ok(result.alerts.includes("RIGHTS_EVIDENCE_STALE"));
});

test("rejects future-dated schedule and rights evidence", () => {
  const result = evaluateBroadcastHealth(healthyInput({
    schedule: { tenantId, channelId, checkedAt: "2026-12-09T12:01:00.000Z", gapDetected: false, currentEntryPublished: true },
    rights: { tenantId, channelId, checkedAt: "2026-12-09T12:01:00.000Z", currentAssetCleared: true }
  }));
  assert.ok(result.alerts.includes("SCHEDULE_EVIDENCE_FROM_FUTURE"));
  assert.ok(result.alerts.includes("RIGHTS_EVIDENCE_FROM_FUTURE"));
});

test("fails closed when schedule or rights evidence timestamps are missing", () => {
  assert.throws(() => evaluateBroadcastHealth(healthyInput({
    schedule: { tenantId, channelId, gapDetected: false, currentEntryPublished: true }
  })), /BROADCAST_HEALTH_SCHEDULE_TIME_INVALID/);
  assert.throws(() => evaluateBroadcastHealth(healthyInput({
    rights: { tenantId, channelId, currentAssetCleared: true }
  })), /BROADCAST_HEALTH_RIGHTS_TIME_INVALID/);
});
