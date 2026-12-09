const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function time(value, code) {
  const parsed = new Date(value).getTime();
  if (!Number.isFinite(parsed)) throw new Error(code);
  return parsed;
}

/**
 * Evaluate one independent channel-health observation.
 *
 * This is a pure decision function. It does not probe a stream, restart a
 * worker, publish a manifest or establish 24/7 availability. The caller must
 * supply authenticated, tenant-bound observations from independent probes.
 */
export function evaluateBroadcastHealth({
  tenantId,
  channelId,
  observedAt = new Date(),
  workerHeartbeatAt,
  outputProbe,
  schedule,
  rights,
  thresholds = {}
}) {
  if (!UUID.test(tenantId || "") || !UUID.test(channelId || "")) {
    throw new Error("BROADCAST_HEALTH_UUID_SCOPE_REQUIRED");
  }

  const now = time(observedAt, "BROADCAST_HEALTH_OBSERVATION_TIME_INVALID");
  const heartbeatLimitMs = thresholds.heartbeatMaxAgeMs ?? 30_000;
  const segmentLimitMs = thresholds.segmentMaxAgeMs ?? 20_000;
  if (!Number.isFinite(heartbeatLimitMs) || heartbeatLimitMs <= 0 ||
      !Number.isFinite(segmentLimitMs) || segmentLimitMs <= 0) {
    throw new Error("BROADCAST_HEALTH_THRESHOLDS_INVALID");
  }

  const alerts = [];
  const heartbeat = time(workerHeartbeatAt, "BROADCAST_HEALTH_HEARTBEAT_INVALID");
  const heartbeatAgeMs = now - heartbeat;
  if (heartbeatAgeMs < 0) alerts.push("WORKER_HEARTBEAT_FROM_FUTURE");
  else if (heartbeatAgeMs > heartbeatLimitMs) alerts.push("WORKER_HEARTBEAT_STALE");

  if (!outputProbe || outputProbe.tenantId !== tenantId || outputProbe.channelId !== channelId) {
    alerts.push("OUTPUT_PROBE_SCOPE_MISMATCH");
  } else {
    if (outputProbe.ok !== true) alerts.push("OUTPUT_NOT_CONFIRMED");
    if (outputProbe.manifestAvailable !== true) alerts.push("HLS_MANIFEST_UNAVAILABLE");
    if (!outputProbe.segmentAt) {
      alerts.push("OUTPUT_SEGMENT_MISSING");
    } else {
      const segmentAt = time(outputProbe.segmentAt, "BROADCAST_HEALTH_SEGMENT_TIME_INVALID");
      const segmentAgeMs = now - segmentAt;
      if (segmentAgeMs < 0) alerts.push("OUTPUT_SEGMENT_FROM_FUTURE");
      else if (segmentAgeMs > segmentLimitMs) alerts.push("OUTPUT_SEGMENT_STALE");
    }
  }

  if (!schedule || schedule.tenantId !== tenantId || schedule.channelId !== channelId) {
    alerts.push("SCHEDULE_SCOPE_MISMATCH");
  } else if (schedule.gapDetected === true) {
    alerts.push("SCHEDULE_GAP_DETECTED");
  } else if (schedule.currentEntryPublished !== true) {
    alerts.push("NO_PUBLISHED_CURRENT_ENTRY");
  }

  if (!rights || rights.tenantId !== tenantId || rights.channelId !== channelId) {
    alerts.push("RIGHTS_CHECK_SCOPE_MISMATCH");
  } else if (rights.currentAssetCleared !== true) {
    alerts.push("CURRENT_ASSET_RIGHTS_NOT_CLEARED");
  }

  const critical = alerts.some(code => [
    "OUTPUT_PROBE_SCOPE_MISMATCH",
    "OUTPUT_NOT_CONFIRMED",
    "HLS_MANIFEST_UNAVAILABLE",
    "OUTPUT_SEGMENT_MISSING",
    "OUTPUT_SEGMENT_STALE",
    "OUTPUT_SEGMENT_FROM_FUTURE",
    "SCHEDULE_SCOPE_MISMATCH",
    "SCHEDULE_GAP_DETECTED",
    "NO_PUBLISHED_CURRENT_ENTRY",
    "RIGHTS_CHECK_SCOPE_MISMATCH",
    "CURRENT_ASSET_RIGHTS_NOT_CLEARED"
  ].includes(code));

  return {
    state: alerts.length === 0 ? "HEALTHY" : critical ? "DEGRADED" : "DEGRADED",
    tenantId,
    channelId,
    observedAt: new Date(now).toISOString(),
    alerts,
    continuousOperationVerified: false,
    requiredAcceptance: "72-hour unattended broadcast soak and full BROADCAST-ACCEPTANCE.md evidence"
  };
}
