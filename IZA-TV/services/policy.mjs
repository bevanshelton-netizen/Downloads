/**
 * IZA-TV server-side policy primitives.
 * These functions are pure guards; callers must obtain tenant identity from
 * authenticated server context and re-check rights immediately before delivery.
 */
export function requireTenantScope(authContext) {
  const tenantId = authContext?.tenantId;
  const brandId = authContext?.brandId;
  if (!tenantId || brandId !== "iza-tv" || authContext?.authenticated !== true) {
    throw new Error("IZA-TV tenant scope is missing or invalid");
  }
  return Object.freeze({ tenantId, brandId: "iza-tv" });
}

export function isRightsCleared({ asset, grants, territory, deliveryMode, at = new Date() }) {
  if (!asset || asset.qcStatus !== "passed" || asset.editorialStatus !== "approved") return false;
  const instant = new Date(at).getTime();
  if (!Number.isFinite(instant) || !territory || !deliveryMode) return false;
  return (grants || []).some((grant) => {
    const start = new Date(grant.startsAt).getTime();
    const end = new Date(grant.endsAt).getTime();
    return grant.status === "cleared"
      && grant.tenantId === asset.tenantId
      && grant.assetId === asset.id
      && Array.isArray(grant.territories) && grant.territories.includes(territory)
      && Array.isArray(grant.deliveryModes) && grant.deliveryModes.includes(deliveryMode)
      && Number.isFinite(start) && Number.isFinite(end)
      && start <= instant && instant < end;
  });
}

export function validateSchedule(entries, { rightsForAsset, territory, deliveryMode, now = new Date() }) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: false, errors: ["Schedule must contain at least one entry"] };
  }
  const errors = [];
  const ordered = [...entries].sort((a,b) =>
    new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );
  for (let i = 0; i < ordered.length; i += 1) {
    const entry = ordered[i];
    const start = new Date(entry.startsAt).getTime();
    const end = new Date(entry.endsAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      errors.push(`Entry ${entry.id || i} has an invalid time window`);
      continue;
    }
    if (i > 0) {
      const previousEnd = new Date(ordered[i - 1].endsAt).getTime();
      if (start < previousEnd) errors.push(`Entry ${entry.id || i} overlaps the previous entry`);
      if (start > previousEnd) errors.push(`Entry ${entry.id || i} leaves an unfilled schedule gap`);
    }
    if (!rightsForAsset(entry.assetId, territory, deliveryMode, now)) {
      errors.push(`Entry ${entry.id || i} is not rights-cleared for ${territory}/${deliveryMode}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Stable transition identity prevents duplicate as-run events after worker retry. */
export function playoutTransitionKey({ tenantId, channelId, scheduleVersionId, entryId, transition }) {
  for (const [key, value] of Object.entries({ tenantId, channelId, scheduleVersionId, entryId, transition })) {
    if (!value) throw new Error(`Missing ${key} for playout transition identity`);
  }
  return [tenantId, channelId, scheduleVersionId, entryId, transition].join(":");
}
