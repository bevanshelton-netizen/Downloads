-- Evidence-backed security, technical QC and editorial release gates.
-- Existing assets remain non-publishable until all three evidence records are present.
BEGIN;

ALTER TABLE iza_tv.media_assets
  ADD COLUMN IF NOT EXISTS security_scan_status text NOT NULL DEFAULT 'pending'
    CHECK (security_scan_status IN ('pending','clean','infected','error')),
  ADD COLUMN IF NOT EXISTS security_scan_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS qc_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS editorial_evidence jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS media_assets_tenant_release_gate_idx
  ON iza_tv.media_assets(tenant_id, security_scan_status, qc_status, editorial_status);

COMMIT;
