import { randomUUID } from "node:crypto";
import { assertMediaReleaseEvidence } from "./media-release.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z][A-Za-z0-9_-]{1,31}$/;

export function createIzaTvCataloguePublisher({ store, tenantId } = {}) {
  if (!store || typeof store.withTenant !== "function" || typeof tenantId !== "string" || !UUID.test(tenantId)) {
    throw new Error("IZA_TV_CATALOGUE_PUBLISHER_CONFIGURATION_REQUIRED");
  }

  return Object.freeze({
    async publish({ catalogueItemId, territory, deliveryMode, actorId, now = new Date() } = {}) {
      if (typeof catalogueItemId !== "string" || !UUID.test(catalogueItemId)) {
        throw new Error("CATALOGUE_ITEM_UUID_REQUIRED");
      }
      if (typeof territory !== "string" || !TOKEN.test(territory) ||
          typeof deliveryMode !== "string" || !TOKEN.test(deliveryMode)) {
        throw new Error("CATALOGUE_PUBLICATION_RIGHTS_SCOPE_INVALID");
      }
      if (typeof actorId !== "string" || !actorId.trim() || actorId.length > 256 || actorId.includes("\0")) {
        throw new Error("CATALOGUE_PUBLICATION_ACTOR_REQUIRED");
      }
      const instant = new Date(now);
      if (!Number.isFinite(instant.getTime())) throw new Error("CATALOGUE_PUBLICATION_TIME_INVALID");

      return store.withTenant(tenantId, async client => {
        const found = await client.query(
          `SELECT ci.id, ci.media_asset_id, ci.publication_status, a.source_sha256,
                  a.processing_state, a.security_scan_status, a.security_scan_evidence,
                  a.qc_status, a.qc_evidence, a.editorial_status, a.editorial_evidence
             FROM iza_tv.catalogue_items ci
             JOIN iza_tv.media_assets a
               ON a.tenant_id = ci.tenant_id AND a.id = ci.media_asset_id
            WHERE ci.tenant_id = $1::uuid AND ci.id = $2::uuid
            FOR UPDATE OF ci, a`,
          [tenantId, catalogueItemId]
        );
        const item = found.rows?.[0];
        if (!item) throw new Error("CATALOGUE_ITEM_NOT_FOUND");
        if (item.processing_state !== "processed-private") {
          throw new Error("CATALOGUE_ASSET_NOT_APPROVED_FOR_PUBLICATION");
        }
        assertMediaReleaseEvidence({
          sourceSha256: item.source_sha256,
          securityScanStatus: item.security_scan_status,
          securityScanEvidence: item.security_scan_evidence,
          qcStatus: item.qc_status,
          qcEvidence: item.qc_evidence,
          editorialStatus: item.editorial_status,
          editorialEvidence: item.editorial_evidence,
          now: instant
        });

        const rights = await client.query(
          `SELECT id FROM iza_tv.rights_grants
            WHERE tenant_id = $1::uuid AND media_asset_id = $2::uuid
              AND status = 'cleared'
              AND starts_at <= $5::timestamptz AND ends_at > $5::timestamptz
              AND territories @> ARRAY[$3]::text[]
              AND delivery_modes @> ARRAY[$4]::text[]
            LIMIT 1`,
          [tenantId, item.media_asset_id, territory, deliveryMode, instant.toISOString()]
        );
        if (rights.rowCount !== 1) throw new Error("CATALOGUE_RIGHTS_NOT_CLEARED");

        const updated = await client.query(
          `UPDATE iza_tv.catalogue_items
              SET publication_status = 'published',
                  published_at = COALESCE(published_at, $3::timestamptz)
            WHERE tenant_id = $1::uuid AND id = $2::uuid
            RETURNING id, slug, publication_status, published_at`,
          [tenantId, catalogueItemId, instant.toISOString()]
        );
        if (updated.rowCount !== 1) throw new Error("CATALOGUE_PUBLICATION_WRITE_FAILED");

        await client.query(
          `INSERT INTO iza_tv.audit_events
             (id, tenant_id, actor_id, action, entity_type, entity_id, occurred_at, metadata)
           VALUES ($1::uuid, $2::uuid, $3, 'catalogue.publish', 'catalogue_item', $4, $5::timestamptz, $6::jsonb)`,
          [
            randomUUID(), tenantId, actorId, catalogueItemId, instant.toISOString(),
            JSON.stringify({ territory, deliveryMode, publicationStatus: "published" })
          ]
        );
        return Object.freeze(updated.rows[0]);
      });
    }
  });
}
