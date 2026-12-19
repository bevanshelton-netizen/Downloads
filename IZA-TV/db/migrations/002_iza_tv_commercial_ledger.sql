-- IZA-TV commercial ledger: payment orders, verified provider events and entitlements.
-- Apply only after 001_iza_tv_tenant_data_plane.sql in the dedicated IZA-TV database.
BEGIN;

CREATE TABLE IF NOT EXISTS iza_tv.payment_orders (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  provider text NOT NULL CHECK (provider = 'ikhokha'),
  external_transaction_id text NOT NULL
    CHECK (external_transaction_id ~ '^[A-Za-z0-9_-]{8,128}$'),
  paylink_id text,
  paylink_url text,
  product_code text NOT NULL CHECK (length(btrim(product_code)) BETWEEN 1 AND 96),
  subject_id text NOT NULL CHECK (length(btrim(subject_id)) BETWEEN 1 AND 256),
  entitlement_seconds bigint NOT NULL CHECK (entitlement_seconds > 0),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency char(3) NOT NULL DEFAULT 'ZAR' CHECK (currency = 'ZAR'),
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','paid','failed','cancelled','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,provider,external_transaction_id),
  UNIQUE (tenant_id,provider,paylink_id),
  CHECK ((paylink_id IS NULL) = (paylink_url IS NULL)),
  CHECK (state NOT IN ('paid','refunded') OR paid_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS iza_tv.payment_events (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  payment_order_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider = 'ikhokha'),
  event_key text NOT NULL CHECK (length(btrim(event_key)) BETWEEN 1 AND 256),
  provider_status text NOT NULL CHECK (provider_status IN ('SUCCESS','FAILURE')),
  response_code text NOT NULL,
  signature_verified boolean NOT NULL CHECK (signature_verified),
  status_confirmed boolean NOT NULL DEFAULT false,
  amount_cents bigint CHECK (amount_cents IS NULL OR amount_cents > 0),
  payload_sha256 char(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,provider,event_key),
  FOREIGN KEY (tenant_id,payment_order_id)
    REFERENCES iza_tv.payment_orders(tenant_id,id)
);

CREATE TABLE IF NOT EXISTS iza_tv.entitlements (
  id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES iza_tv.tenants(id),
  payment_order_id uuid NOT NULL,
  subject_id text NOT NULL CHECK (length(btrim(subject_id)) BETWEEN 1 AND 256),
  product_code text NOT NULL CHECK (length(btrim(product_code)) BETWEEN 1 AND 96),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','expired','revoked')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,payment_order_id,product_code),
  CHECK (ends_at > starts_at),
  CHECK ((state = 'revoked') = (revoked_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,payment_order_id)
    REFERENCES iza_tv.payment_orders(tenant_id,id)
);

CREATE INDEX IF NOT EXISTS payment_orders_tenant_state_idx
  ON iza_tv.payment_orders(tenant_id,state,created_at DESC);
CREATE INDEX IF NOT EXISTS payment_events_tenant_order_idx
  ON iza_tv.payment_events(tenant_id,payment_order_id,received_at DESC);
CREATE INDEX IF NOT EXISTS entitlements_tenant_subject_idx
  ON iza_tv.entitlements(tenant_id,subject_id,state,ends_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payment_orders','payment_events','entitlements'] LOOP
    EXECUTE format('ALTER TABLE iza_tv.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE iza_tv.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON iza_tv.%I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON iza_tv.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;

COMMIT;
