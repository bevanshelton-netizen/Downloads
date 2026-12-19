const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertScope(tenantId, channelId) {
  if (!UUID.test(tenantId || "") || !UUID.test(channelId || "")) {
    throw new Error("CHANNEL_SUPERVISOR_UUID_SCOPE_REQUIRED");
  }
}

function assertSnapshot(snapshot, tenantId, channelId) {
  if (!snapshot || snapshot.tenantId !== tenantId ||
      snapshot.channelId !== channelId ||
      !["running", "stopped", "failed"].includes(snapshot.state)) {
    throw new Error("CHANNEL_RUNTIME_SNAPSHOT_INVALID_OR_CROSS_SCOPE");
  }
  return snapshot;
}

/**
 * Tenant/channel-scoped lifecycle coordinator for an injected runtime adapter.
 *
 * This module never shells out, provisions infrastructure, publishes media,
 * or claims broadcast health. The adapter must authenticate and enforce the
 * same tenant/channel scope at the actual runtime boundary. A successful
 * start is accepted only after an independent inspect confirms "running".
 */
export function createChannelSupervisor({ runtime }) {
  if (!runtime || typeof runtime.inspect !== "function" ||
      typeof runtime.start !== "function" ||
      typeof runtime.stop !== "function") {
    throw new Error("CHANNEL_RUNTIME_ADAPTER_REQUIRED");
  }

  const inFlight = new Map();

  async function serialize(key, operation) {
    if (inFlight.has(key)) return inFlight.get(key);
    const pending = Promise.resolve().then(operation);
    inFlight.set(key, pending);
    try {
      return await pending;
    } finally {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    }
  }

  async function inspect({ tenantId, channelId }) {
    assertScope(tenantId, channelId);
    const snapshot = await runtime.inspect({ tenantId, channelId });
    return assertSnapshot(snapshot, tenantId, channelId);
  }

  async function start({ tenantId, channelId, configRevision, requestedAt = new Date().toISOString() }) {
    assertScope(tenantId, channelId);
    if (typeof configRevision !== "string" || !configRevision.trim()) {
      throw new Error("CHANNEL_CONFIG_REVISION_REQUIRED");
    }
    const key = tenantId + ":" + channelId;
    return serialize(key, async () => {
      const before = await inspect({ tenantId, channelId });
      if (before.state === "running") {
        return { state: "already-running", tenantId, channelId, runtime: before };
      }
      const accepted = await runtime.start({
        tenantId, channelId, configRevision, requestedAt
      });
      if (!accepted || accepted.accepted !== true) {
        throw new Error("CHANNEL_RUNTIME_START_NOT_ACCEPTED");
      }
      const after = await inspect({ tenantId, channelId });
      if (after.state !== "running") {
        throw new Error("CHANNEL_RUNTIME_START_NOT_VERIFIED");
      }
      return { state: "running", tenantId, channelId, runtime: after };
    });
  }

  async function stop({ tenantId, channelId, requestedAt = new Date().toISOString() }) {
    assertScope(tenantId, channelId);
    const key = tenantId + ":" + channelId;
    return serialize(key, async () => {
      const before = await inspect({ tenantId, channelId });
      if (before.state === "stopped") {
        return { state: "already-stopped", tenantId, channelId, runtime: before };
      }
      const accepted = await runtime.stop({ tenantId, channelId, requestedAt });
      if (!accepted || accepted.accepted !== true) {
        throw new Error("CHANNEL_RUNTIME_STOP_NOT_ACCEPTED");
      }
      const after = await inspect({ tenantId, channelId });
      if (after.state !== "stopped") {
        throw new Error("CHANNEL_RUNTIME_STOP_NOT_VERIFIED");
      }
      return { state: "stopped", tenantId, channelId, runtime: after };
    });
  }

  return Object.freeze({ inspect, start, stop });
}
