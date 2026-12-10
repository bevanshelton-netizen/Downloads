import { isRightsCleared, requireTenantScope } from "./policy.mjs";
import { authorizeVODPlayback } from "./playback-gate.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,127}$/;
const TOKEN = /^[A-Za-z][A-Za-z0-9_-]{1,31}$/;

/**
 * Database-backed IZA-TV VOD composition service.
 *
 * The configured tenant is server deployment configuration. Authentication
 * context is verified before any query; the tenant transaction is enforced by
 * the dedicated PostgreSQL store. Output inspection is an independent adapter
 * (for example, a private object-store/CDN probe), and URL signing happens only
 * after the existing fail-closed policy gate accepts every record.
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

      const rows = await store.withTenant(tenantId, async client => {
        const result = await client.query(
          `SELECT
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
           ORDER BY rg.starts_at DESC NULLS LAST`,
          [tenantId, slug]
        );
        return result.rows || [];
      });

      if (!rows.length) throw new Error("IZA_TV_PLAYBACK_TITLE_NOT_FOUND");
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

      // Reject unpublishable records before spending resources on a private
      // output probe. The policy gate repeats these checks before signing.
      if (catalogueItem.tenantId !== tenantId || catalogueItem.mediaAssetId !== asset.id ||
          catalogueItem.publicationStatus !== "published") {
        throw new Error("PLAYBACK_CATALOGUE_NOT_PUBLISHED");
      }
      if (asset.tenantId !== tenantId || asset.processingState !== "processed-private" ||
          asset.qcStatus !== "passed" || asset.editorialStatus !== "approved") {
        throw new Error("PLAYBACK_ASSET_NOT_READY");
      }
      if (asset.masterPlaylistKey !== `tenant/${tenantId}/assets/${asset.id}/hls/master.m3u8`) {
        throw new Error("PLAYBACK_MANIFEST_SCOPE_INVALID");
      }
      if (!isRightsCleared({ asset, grants, territory, deliveryMode, at: instant })) {
        throw new Error("PLAYBACK_RIGHTS_NOT_CLEARED");
      }

      // This adapter must independently inspect the private manifest and its
      // referenced segments; caller-supplied probe evidence is never accepted.
      const playbackProbe = await inspectHlsOutput({
        tenantId,
        assetId: asset.id,
        manifestKey: asset.masterPlaylistKey,
        territory,
        deliveryMode,
        checkedAt: instant.toISOString()
      });

      return authorizeVODPlayback({
        authContext,
        asset,
        catalogueItem,
        grants,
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
