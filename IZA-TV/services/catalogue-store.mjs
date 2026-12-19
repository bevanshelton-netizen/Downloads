const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,127}$/;
const TOKEN = /^[A-Za-z][A-Za-z0-9_-]{1,31}$/;

function requiredToken(value, label) {
  if (typeof value !== "string" || !TOKEN.test(value)) throw new Error(`CATALOGUE_${label.toUpperCase()}_INVALID`);
  return value;
}

function parseCursor(cursor) {
  if (cursor == null || cursor === "") return null;
  if (typeof cursor !== "string" || cursor.length > 512) throw new Error("CATALOGUE_CURSOR_INVALID");
  let parsed;
  try { parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); }
  catch { throw new Error("CATALOGUE_CURSOR_INVALID"); }
  if (!parsed || typeof parsed.publishedAt !== "string" || !Number.isFinite(Date.parse(parsed.publishedAt)) ||
      typeof parsed.id !== "string" || !UUID.test(parsed.id)) throw new Error("CATALOGUE_CURSOR_INVALID");
  return { publishedAt: new Date(parsed.publishedAt).toISOString(), id: parsed.id };
}

function makeCursor(row) {
  return Buffer.from(JSON.stringify({
    publishedAt: new Date(row.published_at).toISOString(),
    id: row.id
  })).toString("base64url");
}

/**
 * Public catalogue reader bound to one configured IZA-TV tenant.
 * It exposes only published, processed, QC-passed, editorially approved
 * assets with current territory and delivery-mode rights.
 */
export function createIzaTvCatalogueStore({ store, tenantId } = {}) {
  if (!store || typeof store.withTenant !== "function" || typeof tenantId !== "string" || !UUID.test(tenantId)) {
    throw new Error("IZA_TV_CATALOGUE_TENANT_STORE_REQUIRED");
  }

  const eligibility = `
    ci.tenant_id = $1::uuid
    AND ci.publication_status = 'published'
    AND ci.published_at IS NOT NULL
    AND a.processing_state = 'processed-private'
    AND a.qc_status = 'passed'
    AND a.editorial_status = 'approved'
    AND EXISTS (
      SELECT 1 FROM iza_tv.rights_grants rg
       WHERE rg.tenant_id = ci.tenant_id
         AND rg.media_asset_id = a.id
         AND rg.status = 'cleared'
         AND rg.starts_at <= now()
         AND rg.ends_at > now()
         AND rg.territories @> ARRAY[$2]::text[]
         AND rg.delivery_modes @> ARRAY[$3]::text[]
    )`;

  return Object.freeze({
    async listPublished({ territory, deliveryMode, search = "", cursor = null, limit = 24 } = {}) {
      const region = requiredToken(territory, "territory");
      const mode = requiredToken(deliveryMode, "delivery_mode");
      if (typeof search !== "string" || search.length > 100 || /[\u0000-\u001f]/.test(search)) {
        throw new Error("CATALOGUE_SEARCH_INVALID");
      }
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("CATALOGUE_LIMIT_INVALID");
      const page = parseCursor(cursor);
      return store.withTenant(tenantId, async client => {
        const params = [tenantId, region, mode, search.trim() || null];
        let pageClause = "";
        if (page) {
          params.push(page.publishedAt, page.id);
          pageClause = ` AND (ci.published_at, ci.id) < ($5::timestamptz, $6::uuid)`;
        }
        params.push(limit + 1);
        const result = await client.query(
          `SELECT ci.id, ci.slug, ci.synopsis, ci.language_code, ci.age_rating,
                  ci.published_at, a.title, a.asset_kind, a.duration_seconds
             FROM iza_tv.catalogue_items ci
             JOIN iza_tv.media_assets a
               ON a.tenant_id = ci.tenant_id AND a.id = ci.media_asset_id
            WHERE ${eligibility}${pageClause}
              AND ($4::text IS NULL OR
                   position(lower($4) in lower(a.title)) > 0 OR
                   position(lower($4) in lower(coalesce(ci.synopsis, ''))) > 0)
            ORDER BY ci.published_at DESC, ci.id DESC
            LIMIT $${params.length}`,
          params
        );
        const rows = result.rows || [];
        const hasMore = rows.length > limit;
        const items = rows.slice(0, limit).map(row => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          kind: row.asset_kind,
          synopsis: row.synopsis,
          languageCode: row.language_code,
          ageRating: row.age_rating,
          durationSeconds: row.duration_seconds,
          publishedAt: new Date(row.published_at).toISOString()
        }));
        return Object.freeze({
          items,
          nextCursor: hasMore ? makeCursor(rows[limit - 1]) : null
        });
      });
    },

    async getPublishedBySlug({ slug, territory, deliveryMode } = {}) {
      if (typeof slug !== "string" || !SLUG.test(slug)) throw new Error("CATALOGUE_SLUG_INVALID");
      const region = requiredToken(territory, "territory");
      const mode = requiredToken(deliveryMode, "delivery_mode");
      return store.withTenant(tenantId, async client => {
        const result = await client.query(
          `SELECT ci.id, ci.slug, ci.synopsis, ci.language_code, ci.age_rating,
                  ci.published_at, a.title, a.asset_kind, a.duration_seconds
             FROM iza_tv.catalogue_items ci
             JOIN iza_tv.media_assets a
               ON a.tenant_id = ci.tenant_id AND a.id = ci.media_asset_id
            WHERE ${eligibility} AND ci.slug = $4
            LIMIT 1`,
          [tenantId, region, mode, slug]
        );
        const row = result.rows?.[0];
        if (!row) return null;
        return Object.freeze({
          id: row.id,
          slug: row.slug,
          title: row.title,
          kind: row.asset_kind,
          synopsis: row.synopsis,
          languageCode: row.language_code,
          ageRating: row.age_rating,
          durationSeconds: row.duration_seconds,
          publishedAt: new Date(row.published_at).toISOString()
        });
      });
    }
  });
}
