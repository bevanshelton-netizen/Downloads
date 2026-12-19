import { isRightsCleared, playoutTransitionKey } from "./policy.mjs";

/**
 * Deterministic playout decision core. A separate supervised worker must
 * execute the returned decision, publish HLS, persist as-run events and retry
 * idempotently. This module does not open sockets or emit a stream.
 */
export function preflightNext({
  tenantId,
  channelId,
  scheduleVersionId,
  entries,
  after = new Date(),
  assetsById,
  grantsByAssetId,
  territory,
  deliveryMode = "linear",
  continuityAssetId
}) {
  if (!tenantId || !channelId || !scheduleVersionId) {
    throw new Error("Tenant, channel and published schedule version are required");
  }
  const now = new Date(after).getTime();
  if (!Number.isFinite(now)) throw new Error("Invalid playout checkpoint time");

  const ordered = [...(entries || [])].sort((a,b) =>
    new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );
  const candidate = ordered.find(entry =>
    new Date(entry.startsAt).getTime() <= now && new Date(entry.endsAt).getTime() > now
  ) || ordered.find(entry => new Date(entry.startsAt).getTime() > now);

  const permitted = (assetId) => {
    const asset = assetsById?.[assetId];
    return asset && asset.tenantId === tenantId && isRightsCleared({
      asset,
      grants: grantsByAssetId?.[assetId] || [],
      territory,
      deliveryMode,
      at: new Date(now)
    });
  };

  let selected = candidate;
  let mode = "scheduled";
  let reason = null;

  if (!candidate || !permitted(candidate.assetId)) {
    if (!candidate) reason = "no-scheduled-entry";
    else reason = "scheduled-entry-failed-rights-or-asset-preflight";
    if (continuityAssetId && permitted(continuityAssetId)) {
      selected = { id: `continuity:${continuityAssetId}`, assetId: continuityAssetId, startsAt: new Date(now).toISOString(), endsAt: null };
      mode = "continuity";
    } else {
      return {
        state: "blocked",
        tenantId, channelId, scheduleVersionId,
        reason: `${reason}; no rights-cleared continuity asset available`,
        decisionAt: new Date(now).toISOString()
      };
    }
  }

  const transitionId = playoutTransitionKey({
    tenantId, channelId, scheduleVersionId,
    entryId: selected.id, transition: mode === "continuity" ? "fallback" : "preflight"
  });
  return {
    state: "ready",
    mode,
    tenantId,
    channelId,
    scheduleVersionId,
    entryId: selected.id,
    assetId: selected.assetId,
    transitionId,
    reason,
    decisionAt: new Date(now).toISOString()
  };
}
