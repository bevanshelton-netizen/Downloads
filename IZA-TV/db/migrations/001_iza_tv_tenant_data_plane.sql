-- IZA-TV isolated PostgreSQL data plane.
-- Apply only to a dedicated IZA-TV database/schema after owner infrastructure verification.
-- App connections must use a non-owner, non-BYPASSRLS role.
BEGIN;

CREATE SCHEMA IF NOT EXISTS iza_tv;
REVOKE ALL ON SCHEMA iza_tv FROM PUBLIC;

CREATE TABLE IF NOT EXISTS iza_tv.tenants (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'provisioning' CHECK (status IN ('provisioning','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS iza_tv.channels (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  timezone text NOT NULL DEFAULT 'Africa/Johannesburg',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','on_air','suspended','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,slug),
  FOREIGN KEY (tenant_id) REFERENCES iza_tv.tenants(id)
);

CREATE TABLE IF NOT EXISTS iza_tv.media_assets (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  asset_kind text NOT NULL CHECK (asset_kind IN ('film','episode','documentary','music_video','live_input','promo','ident','ad','continuity')),
  title text NOT NULL,
  source_object_key text NOT NULL,
  source_sha256 char(64) NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  provenance jsonb NOT NULL,
  qc_status text NOT NULL DEFAULT 'pending' CHECK (qc_status IN ('pending','passed','failed','quarantined')),
  editorial_status text NOT NULL DEFAULT 'draft' CHECK (editorial_status IN ('draft','review','approved','rejected','withdrawn')),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  processing_state text NOT NULL DEFAULT 'awaiting-source' CHECK (processing_state IN ('awaiting-source','queued','processed-private','failed')),
  master_playlist_key text,
  rendition_manifest jsonb NOT NULL DEFAULT '[]'::jsonb,
  media_probe jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,source_object_key)
);

CREATE TABLE IF NOT EXISTS iza_tv.rights_grants (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  media_asset_id uuid NOT NULL,
  rights_holder text NOT NULL,
  agreement_reference text NOT NULL,
  territories text[] NOT NULL CHECK (cardinality(territories) > 0),
  delivery_modes text[] NOT NULL CHECK (cardinality(delivery_modes) > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cleared','expired','revoked')),
  evidence_object_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  CHECK (ends_at > starts_at),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.catalogue_items (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  media_asset_id uuid NOT NULL,
  slug text NOT NULL,
  synopsis text,
  language_code text,
  age_rating text,
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','withdrawn')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,slug),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.schedule_versions (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  channel_id uuid NOT NULL,
  version_number integer NOT NULL CHECK (version_number > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','validated','published','superseded','rolled_back')),
  valid_from timestamptz NOT NULL,
  published_at timestamptz,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,channel_id,version_number),
  FOREIGN KEY (tenant_id,channel_id) REFERENCES iza_tv.channels(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.schedule_entries (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  schedule_version_id uuid NOT NULL,
  media_asset_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('programme','live_input','ad_pod','promo','ident','continuity')),
  position integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (tenant_id,id),
  CHECK (ends_at > starts_at),
  UNIQUE (tenant_id,schedule_version_id,position),
  FOREIGN KEY (tenant_id,schedule_version_id) REFERENCES iza_tv.schedule_versions(tenant_id,id),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.playout_events (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  channel_id uuid NOT NULL,
  schedule_version_id uuid,
  schedule_entry_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('started','completed','failed','fallback','recovered','operator_override')),
  planned_at timestamptz,
  actual_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id,id),
  FOREIGN KEY (tenant_id,channel_id) REFERENCES iza_tv.channels(tenant_id,id),
  FOREIGN KEY (tenant_id,schedule_version_id) REFERENCES iza_tv.schedule_versions(tenant_id,id),
  FOREIGN KEY (tenant_id,schedule_entry_id) REFERENCES iza_tv.schedule_entries(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.audit_events (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  actor_id text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id,id)
);

CREATE INDEX IF NOT EXISTS media_assets_tenant_qc_idx ON iza_tv.media_assets(tenant_id,qc_status,editorial_status);
CREATE INDEX IF NOT EXISTS rights_grants_tenant_window_idx ON iza_tv.rights_grants(tenant_id,starts_at,ends_at,status);
CREATE INDEX IF NOT EXISTS schedule_entries_tenant_time_idx ON iza_tv.schedule_entries(tenant_id,starts_at,ends_at);
CREATE INDEX IF NOT EXISTS playout_events_tenant_channel_time_idx ON iza_tv.playout_events(tenant_id,channel_id,actual_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_tenant_time_idx ON iza_tv.audit_events(tenant_id,occurred_at DESC);

-- RLS is deny-by-default when the trusted API does not set app.tenant_id.
-- This GUC is set by server middleware after authentication, never from request JSON.
DO $$
DECLARE t text;
BEGIN
  ALTER TABLE iza_tv.tenants ENABLE ROW LEVEL SECURITY;
  ALTER TABLE iza_tv.tenants FORCE ROW LEVEL SECURITY;
  CREATE POLICY tenant_registry_isolation ON iza_tv.tenants
    USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

  FOREACH t IN ARRAY ARRAY[
    'channels','media_assets','rights_grants','catalogue_items',
    'schedule_versions','schedule_entries','playout_events','audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE iza_tv.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE iza_tv.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON iza_tv.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;

COMMIT;
),
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'provisioning' CHECK (status IN ('provisioning','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS iza_tv.channels (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  timezone text NOT NULL DEFAULT 'Africa/Johannesburg',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','on_air','suspended','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,slug),
  FOREIGN KEY (tenant_id) REFERENCES iza_tv.tenants(id)
);

CREATE TABLE IF NOT EXISTS iza_tv.media_assets (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  asset_kind text NOT NULL CHECK (asset_kind IN ('film','episode','documentary','music_video','live_input','promo','ident','ad','continuity')),
  title text NOT NULL,
  source_object_key text NOT NULL,
  source_sha256 char(64) NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  provenance jsonb NOT NULL,
  qc_status text NOT NULL DEFAULT 'pending' CHECK (qc_status IN ('pending','passed','failed','quarantined')),
  editorial_status text NOT NULL DEFAULT 'draft' CHECK (editorial_status IN ('draft','review','approved','rejected','withdrawn')),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  processing_state text NOT NULL DEFAULT 'awaiting-source' CHECK (processing_state IN ('awaiting-source','queued','processed-private','failed')),
  master_playlist_key text,
  rendition_manifest jsonb NOT NULL DEFAULT '[]'::jsonb,
  media_probe jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,source_object_key)
);

CREATE TABLE IF NOT EXISTS iza_tv.rights_grants (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  media_asset_id uuid NOT NULL,
  rights_holder text NOT NULL,
  agreement_reference text NOT NULL,
  territories text[] NOT NULL CHECK (cardinality(territories) > 0),
  delivery_modes text[] NOT NULL CHECK (cardinality(delivery_modes) > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cleared','expired','revoked')),
  evidence_object_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  CHECK (ends_at > starts_at),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.catalogue_items (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  media_asset_id uuid NOT NULL,
  slug text NOT NULL,
  synopsis text,
  language_code text,
  age_rating text,
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','withdrawn')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,slug),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.schedule_versions (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  channel_id uuid NOT NULL,
  version_number integer NOT NULL CHECK (version_number > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','validated','published','superseded','rolled_back')),
  valid_from timestamptz NOT NULL,
  published_at timestamptz,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,channel_id,version_number),
  FOREIGN KEY (tenant_id,channel_id) REFERENCES iza_tv.channels(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.schedule_entries (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  schedule_version_id uuid NOT NULL,
  media_asset_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('programme','live_input','ad_pod','promo','ident','continuity')),
  position integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (tenant_id,id),
  CHECK (ends_at > starts_at),
  UNIQUE (tenant_id,schedule_version_id,position),
  FOREIGN KEY (tenant_id,schedule_version_id) REFERENCES iza_tv.schedule_versions(tenant_id,id),
  FOREIGN KEY (tenant_id,media_asset_id) REFERENCES iza_tv.media_assets(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.playout_events (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  channel_id uuid NOT NULL,
  schedule_version_id uuid,
  schedule_entry_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('started','completed','failed','fallback','recovered','operator_override')),
  planned_at timestamptz,
  actual_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id,id),
  FOREIGN KEY (tenant_id,channel_id) REFERENCES iza_tv.channels(tenant_id,id),
  FOREIGN KEY (tenant_id,schedule_version_id) REFERENCES iza_tv.schedule_versions(tenant_id,id),
  FOREIGN KEY (tenant_id,schedule_entry_id) REFERENCES iza_tv.schedule_entries(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.audit_events (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  actor_id text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id,id)
);

CREATE INDEX IF NOT EXISTS media_assets_tenant_qc_idx ON iza_tv.media_assets(tenant_id,qc_status,editorial_status);
CREATE INDEX IF NOT EXISTS rights_grants_tenant_window_idx ON iza_tv.rights_grants(tenant_id,starts_at,ends_at,status);
CREATE INDEX IF NOT EXISTS schedule_entries_tenant_time_idx ON iza_tv.schedule_entries(tenant_id,starts_at,ends_at);
CREATE INDEX IF NOT EXISTS playout_events_tenant_channel_time_idx ON iza_tv.playout_events(tenant_id,channel_id,actual_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_tenant_time_idx ON iza_tv.audit_events(tenant_id,occurred_at DESC);

-- RLS is deny-by-default when the trusted API does not set app.tenant_id.
-- This GUC is set by server middleware after authentication, never from request JSON.
DO $$
DECLARE t text;
BEGIN
  ALTER TABLE iza_tv.tenants ENABLE ROW LEVEL SECURITY;
  ALTER TABLE iza_tv.tenants FORCE ROW LEVEL SECURITY;
  CREATE POLICY tenant_registry_isolation ON iza_tv.tenants
    USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

  FOREACH t IN ARRAY ARRAY[
    'channels','media_assets','rights_grants','catalogue_items',
    'schedule_versions','schedule_entries','playout_events','audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE iza_tv.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE iza_tv.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON iza_tv.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;

COMMIT;
