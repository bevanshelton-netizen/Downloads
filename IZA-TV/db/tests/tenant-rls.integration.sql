\set ON_ERROR_STOP on

-- Run only against a disposable CI PostgreSQL database.
CREATE ROLE iza_tv_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA iza_tv TO iza_tv_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA iza_tv TO iza_tv_app;

INSERT INTO iza_tv.tenants (id, slug, display_name, status) VALUES
  ('11111111-1111-4111-8111-111111111111', 'iza-tv', 'IZA-TV tenant A', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'iza-tv-test-b', 'IZA-TV tenant B', 'active');

INSERT INTO iza_tv.channels (id, tenant_id, slug, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'channel-a', 'Channel A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'channel-b', 'Channel B');

SET ROLE iza_tv_app;


-- Every tenant-owned relation must have both RLS and FORCE RLS enabled.
RESET ROLE;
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

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'iza_tv'
       AND tablename = 'tenants'
       AND policyname = 'tenant_registry_isolation'
  ) THEN
    RAISE EXCEPTION 'Tenant registry policy missing';
  END IF;
END $rls$;

SET ROLE iza_tv_app;

-- No tenant context must expose no tenant-owned records.
BEGIN;
DO $rls$
BEGIN
  IF EXISTS (SELECT 1 FROM iza_tv.channels) OR EXISTS (SELECT 1 FROM iza_tv.tenants) THEN
    RAISE EXCEPTION 'RLS leaked rows without tenant context';
  END IF;
END $rls$;
COMMIT;

-- Tenant A sees only its own tenant registry and channel.
BEGIN;
SELECT set_config('app.tenant_id', '11111111-1111-4111-8111-111111111111', true);
DO $rls$
DECLARE channel_count integer; tenant_count integer; changed integer;
BEGIN
  SELECT count(*) INTO channel_count FROM iza_tv.channels;
  SELECT count(*) INTO tenant_count FROM iza_tv.tenants;
  IF channel_count <> 1 OR tenant_count <> 1 THEN
    RAISE EXCEPTION 'Tenant A isolation failed: channels %, tenants %', channel_count, tenant_count;
  END IF;
  UPDATE iza_tv.channels
     SET name = 'cross-tenant-write'
   WHERE tenant_id = '22222222-2222-4222-8222-222222222222';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 0 THEN
    RAISE EXCEPTION 'Tenant A modified Tenant B data';
  END IF;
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
