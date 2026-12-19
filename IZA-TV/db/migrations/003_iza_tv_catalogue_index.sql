-- Public catalogue keyset-pagination index.
-- Apply after migrations 001 and 002 on the dedicated IZA-TV database.
BEGIN;

CREATE INDEX IF NOT EXISTS catalogue_items_published_tenant_page_idx
  ON iza_tv.catalogue_items (tenant_id, published_at DESC, id DESC)
  WHERE publication_status = 'published' AND published_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS media_assets_public_ready_tenant_idx
  ON iza_tv.media_assets (tenant_id, id)
  WHERE processing_state = 'processed-private'
    AND qc_status = 'passed'
    AND editorial_status = 'approved';

CREATE INDEX IF NOT EXISTS rights_grants_public_lookup_idx
  ON iza_tv.rights_grants (tenant_id, media_asset_id, starts_at, ends_at)
  WHERE status = 'cleared';

COMMIT;
