import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Dedicated IZA-TV PostgreSQL persistence adapter.
 * Inject a pg-compatible Pool. Tenant identity must come from verified server
 * auth context, never from browser-controlled request fields.
 */
export function createIzaTvPostgresStore({ pool }) {
  if (!pool || typeof pool.connect !== "function") {
    throw new Error("IZA_TV_DEDICATED_POSTGRES_POOL_REQUIRED");
  }

  async function inTenantTransaction(tenantId, operation) {
    if (typeof tenantId !== "string" || !UUID.test(tenantId)) {
      throw new Error("IZA_TV_TENANT_UUID_REQUIRED");
    }
    const client = await pool.connect();
    let began = false;
    try {
      await client.query("BEGIN");
      began = true;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      const result = await operation(client);
      await client.query("COMMIT");
      began = false;
      return result;
    } catch (error) {
      if (began) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      throw error;
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    async recordProcessedAsset(record) {
      if (record?.brandId !== "iza-tv" || record?.publishable !== false ||
          record?.state !== "processed-private" ||
          !UUID.test(record?.tenantId || "") ||
          !UUID.test(record?.assetId || "") ||
          !/^[a-f0-9]{64}$/.test(record?.sourceSha256 || "") ||
          typeof record?.masterPlaylistKey !== "string" ||
          record.masterPlaylistKey !== `tenant/${record.tenantId}/assets/${record.assetId}/hls/master.m3u8` ||
          !Array.isArray(record?.renditions) || record.renditions.length === 0 ||
          record.renditions.some(r => !r || !/^[0-9]+p$/.test(r.name || "") ||
            r.playlistKey !== `tenant/${record.tenantId}/assets/${record.assetId}/hls/${r.name}/index.m3u8`) || !record?.probe ||
          !Number.isFinite(record.probe.durationSeconds) || record.probe.durationSeconds <= 0) {
        throw new Error("INVALID_IZA_TV_PRIVATE_ASSET_RECORD");
      }

      return inTenantTransaction(record.tenantId, async client => {
        const result = await client.query(
          `UPDATE iza_tv.media_assets
             SET processing_state = 'processed-private',
                 master_playlist_key = $3,
                 rendition_manifest = $4::jsonb,
                 media_probe = $5::jsonb,
                 processed_at = $6::timestamptz
           WHERE tenant_id = $1::uuid
             AND id = $2::uuid
             AND source_sha256 = $7
           RETURNING id, tenant_id, processing_state, master_playlist_key, processed_at`,
          [
            record.tenantId,
            record.assetId,
            record.masterPlaylistKey,
            JSON.stringify(record.renditions),
            JSON.stringify(record.probe),
            record.processedAt || new Date().toISOString(),
            record.sourceSha256
          ]
        );
        if (result.rowCount !== 1) {
          throw new Error("IZA_TV_ASSET_NOT_FOUND_OR_SOURCE_HASH_MISMATCH");
        }
        return result.rows[0];
      });
    },

    async withTenant(tenantId, operation) {
      if (typeof operation !== "function") throw new Error("TENANT_OPERATION_REQUIRED");
      return inTenantTransaction(tenantId, client => operation(client));
    }
  });
}
