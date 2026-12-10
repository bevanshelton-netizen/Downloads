import { isRightsCleared, requireTenantScope } from "./policy.mjs";
import { authorizeVODPlayback } from "./playback-gate.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,127}$/;
const TOKEN = /^[A-Za-z][A-Za-z0-9_-]{1,31}$/;

const PLAYBACK_RECORD_QUERY = `SELECT
  ci.id AS catalogue_item_id,
  ci.tenant_id AS catalogue_tenant_id,
  ci.media_asset_id,
  ci.publication_status,
  a.id AS asset_id,
  a.tenant_id AS asset_tenant_id,
  a.title,
  a.processing_state,
  a.qc_status,
  a.editorial_status,
  a.master_playlist_key,
  rg.id AS rights_grant_id,
  rg.status AS rights_status,
  rg.territories,
  rg.delivery_modes,
  rg.starts_at,
  rg.ends_at
FROM iza_tv.catalogue_items ci
JOIN iza_tv.media_assets a
  ON a.tenant_id = ci.tenant_id AND a.id = ci.media_asset_id
LEFT JOIN iza_tv.rights_grants rg
  ON rg.tenant_id = a.tenant_id AND rg.media_asset_id = a.id
WHERE ci.tenant_id = $1::uuid AND ci.slug = $2
ORDER BY rg.starts_at DESC NULLS LAST`;

function mapPlaybackRecords(rows, tenantId) {
  const first = rows[0];
  const asset = {
    id: first.asset_id,
    tenantId: first.asset_tenant_id,
    title: first.title,
    processingState: first.processing_state,
    qcStatus: first.qc_status,
    editorialStatus: first.editorial_status,
    masterPlaylistKey: first.master_playlist_key
  };
  const catalogueItem = {
    id: first.catalogue_item_id,
    tenantId: first.catalogue_tenant_id,
    mediaAssetId: first.media_asset_id,
    publicationStatus: first.publication_status
  };
  const grants = rows.filter(row => row.rights_grant_id).map(row => ({
    id: row.rights_grant_id,
    tenantId: row.asset_tenant_id,
    assetId: row.asset_id,
    status: row.rights_status,
    territories: row.territories,
    deliveryModes: row.delivery_modes,
    startsAt: row.starts_at,
    endsAt: row.ends_at
  }));
  return { asset, catalogueItem, grants };
}

/**
 * Database-backed IZA-TV VOD composition service.
 *
 * Authentication and the configured tenant are checked server-side. The
 * service reads catalogue/asset/rights data under transaction-local tenant
 * scope, rejects unpublishable records before probing, independently inspects
 * private HLS output, then re-reads all authorization records so rights or
 * publication changes during the probe are observed before URL signing.
 */
export function createIzaTvPlaybackService({
  store,
  tenantId,
  inspectHlsOutput,
  signPlaybackUrl
} = {}) {
  if (!store || typeof store.withTenant !== "function" ||
      typeof tenantId !== "string" || !UUID.test(tenantId) ||
      typeof inspectHlsOutput !== "function" ||
      typeof signPlaybackUrl !== "function") {
    throw new Error("IZA_TV_PLAYBACK_SERVICE_CONFIGURATION_REQUIRED");
  }

  return Object.freeze({
    async authorize({ authContext, slug, territory, deliveryMode, now = new Date(),
      probeMaxAgeMs, tokenTtlSeconds } = {}) {
      const scope = requireTenantScope(authContext);
      if (scope.tenantId !== tenantId) throw new Error("IZA_TV_PLAYBACK_AUTH_TENANT_MISMATCH");
      if (typeof slug !== "string" || !SLUG.test(slug)) throw new Error("IZA_TV_PLAYBACK_SLUG_INVALID");
      if (typeof territory !== "string" || !TOKEN.test(territory) ||
          typeof deliveryMode !== "string" || !TOKEN.test(deliveryMode)) {
        throw new Error("IZA_TV_PLAYBACK_RIGHTS_SCOPE_INVALID");
      }
      const instant = new Date(now);
      if (!Number.isFinite(instant.getTime())) throw new Error("IZA_TV_PLAYBACK_TIME_INVALID");

      const loadRecords = () => store.withTenant(tenantId, async client => {
        const result = await client.query(PLAYBACK_RECORD_QUERY, [tenantId, slug]);
        return result.rows || [];
      });

      const rows = await loadRecords();
      if (!rows.length) throw new Error("IZA_TV_PLAYBACK_TITLE_NOT_FOUND");
      const initial = mapPlaybackRecords(rows, tenantId);

      // Reject unpublishable records before spending resources on a private
      // output probe. The policy gate repeats these checks before signing.
      if (initial.catalogueItem.tenantId !== tenantId ||
          initial.catalogueItem.mediaAssetId !== initial.asset.id ||
          initial.catalogueItem.publicationStatus !== "published") {
        throw new Error("PLAYBACK_CATALOGUE_NOT_PUBLISHED");
      }
      if (initial.asset.tenantId !== tenantId ||
          initial.asset.processingState !== "processed-private" ||
          initial.asset.qcStatus !== "passed" ||
          initial.asset.editorialStatus !== "approved") {
        throw new Error("PLAYBACK_ASSET_NOT_READY");
      }
      if (initial.asset.masterPlaylistKey !==
          `tenant/${tenantId}/assets/${initial.asset.id}/hls/master.m3u8`) {
        throw new Error("PLAYBACK_MANIFEST_SCOPE_INVALID");
      }
      if (!isRightsCleared({
        asset: initial.asset,
        grants: initial.grants,
        territory,
        deliveryMode,
        at: instant
      })) {
        throw new Error("PLAYBACK_RIGHTS_NOT_CLEARED");
      }

      // Never accept probe evidence supplied by the browser or request body.
      const playbackProbe = await inspectHlsOutput({
        tenantId,
        assetId: initial.asset.id,
        manifestKey: initial.asset.masterPlaylistKey,
        territory,
        deliveryMode,
        checkedAt: instant.toISOString()
      });

      // Rights, publication or asset state may change while the output probe
      // runs. Re-read them under a fresh tenant transaction immediately before
      // the fail-closed gate invokes the signer.
      const currentRows = await loadRecords();
      if (!currentRows.length) throw new Error("IZA_TV_PLAYBACK_TITLE_NOT_FOUND");
      const current = mapPlaybackRecords(currentRows, tenantId);

      return authorizeVODPlayback({
        authContext,
        asset: current.asset,
        catalogueItem: current.catalogueItem,
        grants: current.grants,
        territory,
        deliveryMode,
        playbackProbe,
        signPlaybackUrl,
        now: instant,
        ...(probeMaxAgeMs === undefined ? {} : { probeMaxAgeMs }),
        ...(tokenTtlSeconds === undefined ? {} : { tokenTtlSeconds })
      });
    }
  });
}
