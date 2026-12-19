import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function stableEventUuid(value) {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/**
 * One deterministic channel transition tick.
 * The output adapter is deliberately injected: this module does not claim
 * to encode, package or publish a continuous channel by itself.
 */
export function createLinearPlayoutTick({ store, output, rightsCheck, continuityProvider }) {
  if (!store?.listRightsClearedSchedule || !store?.recordAsRunEvent ||
      typeof output?.transition !== "function" ||
      typeof rightsCheck !== "function" ||
      typeof continuityProvider !== "function") {
    throw new Error("LINEAR_PLAYOUT_DEPENDENCIES_REQUIRED");
  }

  return async function tick({ tenantId, channelId, territory, deliveryMode = "linear", at = new Date() }) {
    if (!UUID.test(tenantId || "") || !UUID.test(channelId || "")) {
      throw new Error("LINEAR_PLAYOUT_UUID_SCOPE_REQUIRED");
    }
    const now = new Date(at);
    if (!Number.isFinite(now.getTime())) throw new Error("LINEAR_PLAYOUT_TIME_INVALID");
    const nowIso = now.toISOString();
    const horizonIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const entries = await store.listRightsClearedSchedule({
      tenantId, channelId, territory, deliveryMode, from: nowIso, to: horizonIso
    });
    if (!Array.isArray(entries)) throw new Error("LINEAR_PLAYOUT_SCHEDULE_RESULT_INVALID");

    // Treat the schedule adapter as an untrusted boundary. Validate every row,
    // not only the row selected for this tick, so a poisoned future row cannot
    // remain latent until a later transition.
    let previousEnd = null;
    for (const entry of entries) {
      if (!entry || entry.tenant_id !== tenantId ||
          !UUID.test(entry.schedule_version_id || "") ||
          !UUID.test(entry.schedule_entry_id || "") ||
          !UUID.test(entry.media_asset_id || "") ||
          typeof entry.starts_at !== "string" || typeof entry.ends_at !== "string" ||
          !Number.isFinite(Date.parse(entry.starts_at)) ||
          !Number.isFinite(Date.parse(entry.ends_at)) ||
          Date.parse(entry.ends_at) <= Date.parse(entry.starts_at) ||
          typeof entry.master_playlist_key !== "string" ||
          entry.master_playlist_key !== "tenant/" + tenantId + "/assets/" + entry.media_asset_id + "/hls/master.m3u8") {
        return { state: "blocked", tenantId, channelId, reason: "schedule row failed tenant, identity, time or media-path validation" };
      }
      if (previousEnd !== null && Date.parse(entry.starts_at) < previousEnd) {
        return { state: "blocked", tenantId, channelId, reason: "published schedule contains overlapping or unordered entries" };
      }
      previousEnd = Date.parse(entry.ends_at);
    }

    let candidate = entries.find(entry =>
      Date.parse(entry.starts_at) <= now.getTime() &&
      Date.parse(entry.ends_at) > now.getTime()
    );
    let mode = "scheduled";
    let reason = null;

    if (candidate && !await rightsCheck({
      tenantId, assetId: candidate.media_asset_id, territory, deliveryMode, at: nowIso
    })) {
      reason = "scheduled-asset-rights-recheck-failed";
      candidate = null;
    } else if (!candidate) {
      reason = entries.length ? "no-current-schedule-entry" : "no-rights-cleared-schedule-entry";
    }

    if (!candidate) {
      const fallback = await continuityProvider({ tenantId, territory, deliveryMode, at: nowIso });
      if (!fallback || fallback.tenantId !== tenantId ||
          !UUID.test(fallback.assetId || "") ||
          !UUID.test(fallback.continuitySessionId || "") ||
          typeof fallback.masterPlaylistKey !== "string" ||
          fallback.masterPlaylistKey !== "tenant/" + tenantId + "/assets/" + fallback.assetId + "/hls/master.m3u8") {
        return { state: "blocked", tenantId, channelId, reason: reason + "; no tenant-bound continuity asset" };
      }
      if (!await rightsCheck({ tenantId, assetId: fallback.assetId, territory, deliveryMode, at: nowIso })) {
        return { state: "blocked", tenantId, channelId, reason: reason + "; continuity rights recheck failed" };
      }
      candidate = {
        tenant_id: tenantId,
        schedule_version_id: null,
        schedule_entry_id: null,
        media_asset_id: fallback.assetId,
        master_playlist_key: fallback.masterPlaylistKey,
        continuitySessionId: fallback.continuitySessionId,
        starts_at: nowIso,
        ends_at: null
      };
      mode = "continuity";
    }

    if (candidate.tenant_id !== tenantId || !UUID.test(candidate.media_asset_id || "") ||
        typeof candidate.master_playlist_key !== "string" ||
        candidate.master_playlist_key !== "tenant/" + tenantId + "/assets/" + candidate.media_asset_id + "/hls/master.m3u8") {
      return { state: "blocked", tenantId, channelId, reason: "selected asset failed tenant-bound playback preflight" };
    }

    const entryIdentity = candidate.schedule_entry_id || ("continuity:" + candidate.media_asset_id + ":" + (candidate.continuitySessionId || "missing-session"));
    const transitionKey = [tenantId, channelId, candidate.schedule_version_id || "continuity", entryIdentity, mode].join(":");
    const eventId = stableEventUuid(transitionKey);
    const started = await output.transition({
      tenantId, channelId,
      assetId: candidate.media_asset_id,
      masterPlaylistKey: candidate.master_playlist_key,
      mode,
      idempotencyKey: transitionKey
    });
    if (started?.state !== "started" ||
        (started.metadata !== undefined && (!started.metadata || typeof started.metadata !== "object" || Array.isArray(started.metadata)))) {
      throw new Error("PLAYOUT_OUTPUT_TRANSITION_NOT_CONFIRMED");
    }

    await store.recordAsRunEvent({
      tenantId,
      id: eventId,
      channelId,
      scheduleVersionId: candidate.schedule_version_id || null,
      scheduleEntryId: candidate.schedule_entry_id || null,
      eventType: mode === "continuity" ? "fallback" : "started",
      plannedAt: candidate.starts_at,
      actualAt: nowIso,
      details: {
        mode,
        assetId: candidate.media_asset_id,
        transitionKey,
        reason,
        output: started.metadata || {}
      }
    });
    return {
      state: "started",
      mode,
      tenantId,
      channelId,
      assetId: candidate.media_asset_id,
      eventId,
      idempotencyKey: transitionKey
    };
  };
}

export { stableEventUuid };
