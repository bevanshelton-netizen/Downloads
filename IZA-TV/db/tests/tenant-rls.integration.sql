\set ON_ERROR_STOP on

-- Run only against a disposable CI PostgreSQL database.
CREATE ROLE iza_tv_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA iza_tv TO iza_tv_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA iza_tv TO iza_tv_app;

-- Two independent tenants, each with a complete related data graph.
INSERT INTO iza_tv.tenants (id, slug, display_name, status) VALUES
  ('11111111-1111-4111-8111-111111111111', 'iza-tv', 'IZA-TV tenant A', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'iza-tv-test-b', 'IZA-TV tenant B', 'active');

INSERT INTO iza_tv.channels (id, tenant_id, slug, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'channel-a', 'Channel A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'channel-b', 'Channel B');

INSERT INTO iza_tv.media_assets
  (id, tenant_id, asset_kind, title, source_object_key, source_sha256, provenance)
VALUES
  ('a1000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'film', 'Asset A', 'tenant-a/source.mp4', repeat('a',64), '{"source":"test"}'),
  ('b1000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'film', 'Asset B', 'tenant-b/source.mp4', repeat('b',64), '{"source":"test"}');

INSERT INTO iza_tv.rights_grants
  (id, tenant_id, media_asset_id, rights_holder, agreement_reference, territories, delivery_modes, starts_at, ends_at, status, evidence_object_key)
VALUES
  ('a2000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'a1000000-0000-4000-8000-000000000001', 'Holder A', 'AG-A', ARRAY['ZA'], ARRAY['ott'], now(), now()+interval '30 days', 'cleared', 'tenant-a/rights.pdf'),
  ('b2000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'b1000000-0000-4000-8000-000000000002', 'Holder B', 'AG-B', ARRAY['ZA'], ARRAY['ott'], now(), now()+interval '30 days', 'cleared', 'tenant-b/rights.pdf');

INSERT INTO iza_tv.catalogue_items
  (id, tenant_id, media_asset_id, slug, synopsis, publication_status)
VALUES
  ('a3000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'a1000000-0000-4000-8000-000000000001', 'catalogue-a', 'A fixture', 'published'),
  ('b3000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'b1000000-0000-4000-8000-000000000002', 'catalogue-b', 'B fixture', 'published');

INSERT INTO iza_tv.schedule_versions
  (id, tenant_id, channel_id, version_number, state, valid_from)
VALUES
  ('a4000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1, 'published', now()),
  ('b4000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 1, 'published', now());

INSERT INTO iza_tv.schedule_entries
  (id, tenant_id, schedule_version_id, media_asset_id, starts_at, ends_at, entry_type, position)
VALUES
  ('a5000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'a4000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', now(), now()+interval '1 hour', 'programme', 0),
  ('b5000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'b4000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000002', now(), now()+interval '1 hour', 'programme', 0);

INSERT INTO iza_tv.playout_events
  (id, tenant_id, channel_id, schedule_version_id, schedule_entry_id, event_type)
VALUES
  ('a6000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a4000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'started'),
  ('b6000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b4000000-0000-4000-8000-000000000002', 'b5000000-0000-4000-8000-000000000002', 'started');

INSERT INTO iza_tv.audit_events
  (id, tenant_id, actor_id, action, entity_type, entity_id)
VALUES
  ('a7000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'operator-a', 'created', 'channel', 'channel-a'),
  ('b7000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'operator-b', 'created', 'channel', 'channel-b');

-- Every tenant-owned relation must have both RLS and FORCE RLS enabled.
DO $rls$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
    INTO missing
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'iza_tv'
     AND c.relkind = 'r'
     AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'RLS or FORCE RLS missing on: %', missing;
  END IF;

  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'iza_tv') <> 9 THEN
    RAISE EXCEPTION 'Expected RLS policies on all 9 tenant-owned tables';
  END IF;
END $rls$;

SET ROLE iza_tv_app;

-- No tenant context must expose no tenant-owned records.
BEGIN;
DO $rls$
BEGIN
  IF EXISTS (SELECT 1 FROM iza_tv.tenants)
     OR EXISTS (SELECT 1 FROM iza_tv.channels)
     OR EXISTS (SELECT 1 FROM iza_tv.media_assets)
     OR EXISTS (SELECT 1 FROM iza_tv.rights_grants)
     OR EXISTS (SELECT 1 FROM iza_tv.catalogue_items)
     OR EXISTS (SELECT 1 FROM iza_tv.schedule_versions)
     OR EXISTS (SELECT 1 FROM iza_tv.schedule_entries)
     OR EXISTS (SELECT 1 FROM iza_tv.playout_events)
     OR EXISTS (SELECT 1 FROM iza_tv.audit_events) THEN
    RAISE EXCEPTION 'RLS leaked rows without tenant context';
  END IF;
END $rls$;
COMMIT;

-- Tenant A can see only its own rows in every tenant-owned table.
BEGIN;
SELECT set_config('app.tenant_id', '11111111-1111-4111-8111-111111111111', true);
DO $rls$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM iza_tv.tenants; IF n <> 1 THEN RAISE EXCEPTION 'tenant registry isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.channels; IF n <> 1 THEN RAISE EXCEPTION 'channel isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.media_assets; IF n <> 1 THEN RAISE EXCEPTION 'media asset isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.rights_grants; IF n <> 1 THEN RAISE EXCEPTION 'rights grant isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.catalogue_items; IF n <> 1 THEN RAISE EXCEPTION 'catalogue isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.schedule_versions; IF n <> 1 THEN RAISE EXCEPTION 'schedule version isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.schedule_entries; IF n <> 1 THEN RAISE EXCEPTION 'schedule entry isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.playout_events; IF n <> 1 THEN RAISE EXCEPTION 'playout event isolation failed'; END IF;
  SELECT count(*) INTO n FROM iza_tv.audit_events; IF n <> 1 THEN RAISE EXCEPTION 'audit event isolation failed'; END IF;
END $rls$;

-- Cross-tenant updates/deletes are invisible and cannot mutate tenant B rows.
DO $rls$
DECLARE changed integer;
BEGIN
  UPDATE iza_tv.media_assets SET title='forbidden' WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant media update succeeded'; END IF;
  DELETE FROM iza_tv.rights_grants WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant rights delete succeeded'; END IF;
  UPDATE iza_tv.catalogue_items SET synopsis='forbidden' WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant catalogue update succeeded'; END IF;
  DELETE FROM iza_tv.schedule_versions WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant schedule delete succeeded'; END IF;
  UPDATE iza_tv.schedule_entries SET position=9 WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant schedule entry update succeeded'; END IF;
  DELETE FROM iza_tv.playout_events WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant playout delete succeeded'; END IF;
  UPDATE iza_tv.audit_events SET action='forbidden' WHERE tenant_id='22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 0 THEN RAISE EXCEPTION 'cross-tenant audit update succeeded'; END IF;
END $rls$;

-- Exercise UPDATE and DELETE isolation uniformly across every tenant-owned table.
DO $rls$
DECLARE
  table_name text;
  affected integer;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tenants','channels','media_assets','rights_grants','catalogue_items',
    'schedule_versions','schedule_entries','playout_events','audit_events'
  ] LOOP
    IF table_name = 'tenants' THEN
      EXECUTE 'UPDATE iza_tv.tenants SET id = id WHERE id = $1'
        USING '22222222-2222-4222-8222-222222222222'::uuid;
      GET DIAGNOSTICS affected = ROW_COUNT;
      IF affected <> 0 THEN
        RAISE EXCEPTION 'Cross-tenant UPDATE exposed rows in %', table_name;
      END IF;

      EXECUTE 'DELETE FROM iza_tv.tenants WHERE id = $1'
        USING '22222222-2222-4222-8222-222222222222'::uuid;
      GET DIAGNOSTICS affected = ROW_COUNT;
      IF affected <> 0 THEN
        RAISE EXCEPTION 'Cross-tenant DELETE exposed rows in %', table_name;
      END IF;
    ELSE
      EXECUTE format(
        'UPDATE iza_tv.%I SET tenant_id = tenant_id WHERE tenant_id = $1',
        table_name
      ) USING '22222222-2222-4222-8222-222222222222'::uuid;
      GET DIAGNOSTICS affected = ROW_COUNT;
      IF affected <> 0 THEN
        RAISE EXCEPTION 'Cross-tenant UPDATE exposed rows in %', table_name;
      END IF;

      EXECUTE format(
        'DELETE FROM iza_tv.%I WHERE tenant_id = $1',
        table_name
      ) USING '22222222-2222-4222-8222-222222222222'::uuid;
      GET DIAGNOSTICS affected = ROW_COUNT;
      IF affected <> 0 THEN
        RAISE EXCEPTION 'Cross-tenant DELETE exposed rows in %', table_name;
      END IF;
    END IF;
  END LOOP;
END $rls$;

-- A tenant A session cannot insert a row attributed to tenant B.
DO $rls$
BEGIN
  BEGIN
    INSERT INTO iza_tv.channels (id, tenant_id, slug, name)
    VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            '22222222-2222-4222-8222-222222222222', 'forbidden', 'Forbidden');
    RAISE EXCEPTION 'Cross-tenant insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $rls$;

-- Every tenant-owned table must reject an otherwise-valid insert for tenant B.
DO $rls$
BEGIN
  BEGIN
    INSERT INTO iza_tv.tenants (id,slug,display_name,status)
    VALUES ('22222222-2222-4222-8222-222222222222','forbidden-tenant','Forbidden','active');
    RAISE EXCEPTION 'Cross-tenant tenant-registry insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.channels (id,tenant_id,slug,name)
    VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','22222222-2222-4222-8222-222222222222','forbidden-channel','Forbidden');
    RAISE EXCEPTION 'Cross-tenant channel insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.media_assets
      (id,tenant_id,asset_kind,title,source_object_key,source_sha256,provenance)
    VALUES
      ('e1000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','film','Forbidden','tenant-b/forbidden.mp4',repeat('e',64),'{"source":"test"}');
    RAISE EXCEPTION 'Cross-tenant media asset insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.rights_grants
      (id,tenant_id,media_asset_id,rights_holder,agreement_reference,territories,delivery_modes,starts_at,ends_at,status,evidence_object_key)
    VALUES
      ('e2000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','b1000000-0000-4000-8000-000000000002','Holder','FORBIDDEN',ARRAY['ZA'],ARRAY['ott'],now(),now()+interval '1 day','cleared','tenant-b/forbidden.pdf');
    RAISE EXCEPTION 'Cross-tenant rights insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.catalogue_items
      (id,tenant_id,media_asset_id,slug,publication_status)
    VALUES
      ('e3000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','b1000000-0000-4000-8000-000000000002','forbidden-catalogue','draft');
    RAISE EXCEPTION 'Cross-tenant catalogue insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.schedule_versions
      (id,tenant_id,channel_id,version_number,state,valid_from)
    VALUES
      ('e4000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',99,'draft',now());
    RAISE EXCEPTION 'Cross-tenant schedule-version insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.schedule_entries
      (id,tenant_id,schedule_version_id,media_asset_id,starts_at,ends_at,entry_type,position)
    VALUES
      ('e5000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','b4000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002',now(),now()+interval '1 hour','programme',99);
    RAISE EXCEPTION 'Cross-tenant schedule-entry insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.playout_events
      (id,tenant_id,channel_id,event_type)
    VALUES
      ('e6000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','started');
    RAISE EXCEPTION 'Cross-tenant playout-event insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO iza_tv.audit_events
      (id,tenant_id,actor_id,action,entity_type,entity_id)
    VALUES
      ('e7000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','operator','forbidden','channel','channel-b');
    RAISE EXCEPTION 'Cross-tenant audit-event insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $rls$;

-- Composite foreign keys must reject cross-tenant references.
DO $rls$
BEGIN
  BEGIN
    INSERT INTO iza_tv.schedule_entries
      (id, tenant_id, schedule_version_id, media_asset_id, starts_at, ends_at, entry_type, position)
    VALUES
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
       '11111111-1111-4111-8111-111111111111',
       'a4000000-0000-4000-8000-000000000001',
       'b1000000-0000-4000-8000-000000000002',
       now(), now()+interval '1 hour', 'programme', 99);
    RAISE EXCEPTION 'Cross-tenant composite foreign key unexpectedly succeeded';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END $rls$;
COMMIT;

-- Transaction-local tenant context must not survive into the next transaction.
BEGIN;
DO $rls$
BEGIN
  IF EXISTS (SELECT 1 FROM iza_tv.channels) THEN
    RAISE EXCEPTION 'Transaction-local tenant context leaked into a new transaction';
  END IF;
END $rls$;
COMMIT;

-- The runtime role must not have owner or RLS-bypass powers.
RESET ROLE;
DO $rls$
DECLARE bypass boolean; superuser boolean;
BEGIN
  SELECT rolbypassrls, rolsuper INTO bypass, superuser
    FROM pg_roles WHERE rolname = 'iza_tv_app';
  IF bypass OR superuser THEN
    RAISE EXCEPTION 'Runtime role has elevated privileges';
  END IF;
END $rls$;
