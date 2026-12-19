import { requireTenantScope, isRightsCleared } from "./policy.mjs";

const DEFAULT_PROBE_MAX_AGE_MS = 2 * 60 * 1000;
const DEFAULT_TOKEN_TTL_SECONDS = 5 * 60;

function reject(code) { throw new Error(code); }

/**
 * Fail-closed VOD playback gate. All records and probe evidence must already
 * have been loaded by trusted server adapters under the authenticated tenant.
 * URL signing is deliberately the final operation after every policy check.
 */
export async function authorizeVODPlayback({
  authContext,
  asset,
  catalogueItem,
  grants,
  territory,
  deliveryMode,
  playbackProbe,
  signPlaybackUrl,
  now = new Date(),
  probeMaxAgeMs = DEFAULT_PROBE_MAX_AGE_MS,
  tokenTtlSeconds = DEFAULT_TOKEN_TTL_SECONDS
}) {
  const scope = requireTenantScope(authContext);
  const instant = new Date(now).getTime();
  if (!Number.isFinite(instant)) reject("PLAYBACK_TIME_INVALID");
  if (typeof signPlaybackUrl !== "function") reject("PLAYBACK_SIGNER_REQUIRED");
  if (!Number.isSafeInteger(tokenTtlSeconds) || tokenTtlSeconds < 30 || tokenTtlSeconds > 900) {
    reject("PLAYBACK_TOKEN_TTL_INVALID");
  }
  if (!Number.isSafeInteger(probeMaxAgeMs) || probeMaxAgeMs < 1000 || probeMaxAgeMs > 10 * 60 * 1000) {
    reject("PLAYBACK_PROBE_AGE_INVALID");
  }

  if (!asset || asset.tenantId !== scope.tenantId) reject("PLAYBACK_ASSET_TENANT_MISMATCH");
  if (!catalogueItem || catalogueItem.tenantId !== scope.tenantId ||
      catalogueItem.mediaAssetId !== asset.id ||
      catalogueItem.publicationStatus !== "published") {
    reject("PLAYBACK_CATALOGUE_NOT_PUBLISHED");
  }
  if (asset.processingState !== "processed-private" ||
      asset.qcStatus !== "passed" ||
      asset.editorialStatus !== "approved") {
    reject("PLAYBACK_ASSET_NOT_READY");
  }

  const expectedManifestKey = `tenant/${scope.tenantId}/assets/${asset.id}/hls/master.m3u8`;
  if (asset.masterPlaylistKey !== expectedManifestKey) reject("PLAYBACK_MANIFEST_SCOPE_INVALID");

  const probeTime = new Date(playbackProbe?.checkedAt).getTime();
  if (!playbackProbe ||
      playbackProbe.status !== "healthy" ||
      playbackProbe.tenantId !== scope.tenantId ||
      playbackProbe.assetId !== asset.id ||
      playbackProbe.manifestKey !== expectedManifestKey ||
      !/^[a-f0-9]{64}$/i.test(playbackProbe.manifestSha256 || "") ||
      !Number.isSafeInteger(playbackProbe.segmentCount) ||
      playbackProbe.segmentCount < 1 ||
      !Number.isFinite(probeTime) ||
      probeTime > instant ||
      instant - probeTime > probeMaxAgeMs) {
    reject("PLAYBACK_OUTPUT_EVIDENCE_INVALID");
  }

  if (!isRightsCleared({ asset, grants, territory, deliveryMode, at: new Date(instant) })) {
    reject("PLAYBACK_RIGHTS_NOT_CLEARED");
  }

  const signed = await signPlaybackUrl({
    tenantId: scope.tenantId,
    assetId: asset.id,
    manifestKey: expectedManifestKey,
    territory,
    deliveryMode,
    expiresInSeconds: tokenTtlSeconds
  });
  let parsed;
  try { parsed = new URL(signed?.url); } catch { reject("PLAYBACK_SIGNED_URL_INVALID"); }
  const expiresAt = new Date(signed?.expiresAt).getTime();
  if (parsed.protocol !== "https:" ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= instant ||
      expiresAt > instant + tokenTtlSeconds * 1000 + 5000) {
    reject("PLAYBACK_SIGNED_URL_INVALID");
  }

  return Object.freeze({
    allowed: true,
    tenantId: scope.tenantId,
    assetId: asset.id,
    url: parsed.toString(),
    expiresAt: new Date(expiresAt).toISOString(),
    territory,
    deliveryMode
  });
}
