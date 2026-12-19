import { createHash, randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TRANSACTION = /^[A-Za-z0-9_-]{8,128}$/;

function text(value, label, max = 256) {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\0")) {
    throw new Error(label + "_INVALID");
  }
  return value.trim();
}
function uuid(value, label) {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(label + "_UUID_INVALID");
  return value;
}
function positiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(label + "_INVALID");
  return value;
}
function mapOrder(row) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    provider: row.provider,
    externalTransactionID: row.external_transaction_id,
    paylinkID: row.paylink_id,
    paylinkUrl: row.paylink_url,
    productCode: row.product_code,
    subjectId: row.subject_id,
    entitlementSeconds: Number(row.entitlement_seconds),
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.state,
    paidAt: row.paid_at
  };
}

/**
 * Tenant-scoped iKhokha order and entitlement ledger.
 * Call recordVerifiedPaymentEvent only from the iKhokha adapter after
 * callback signature validation and independent status/amount confirmation.
 */
export function createIzaTvPaymentStore({ pool, now = () => new Date() } = {}) {
  if (!pool || typeof pool.connect !== "function" || typeof now !== "function") {
    throw new Error("IZA_TV_PAYMENT_STORE_CONFIGURATION_REQUIRED");
  }

  async function inTenantTransaction(tenantId, operation) {
    uuid(tenantId, "TENANT");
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
      if (began) { try { await client.query("ROLLBACK"); } catch {} }
      throw error;
    } finally {
      client.release();
    }
  }

  async function selectOrder(client, tenantId, externalTransactionID, lock = false) {
    const result = await client.query(
      "SELECT id,tenant_id,provider,external_transaction_id,paylink_id,paylink_url,product_code,subject_id," +
      "entitlement_seconds,amount_cents,currency,state,paid_at " +
      "FROM iza_tv.payment_orders WHERE tenant_id=$1::uuid AND provider='ikhokha' " +
      "AND external_transaction_id=$2" + (lock ? " FOR UPDATE" : ""),
      [tenantId, externalTransactionID]
    );
    return result.rows[0] || null;
  }

  return Object.freeze({
    async createPendingOrder({
      tenantId, id = randomUUID(), externalTransactionID, productCode, subjectId,
      entitlementSeconds, amountCents, currency = "ZAR"
    } = {}) {
      uuid(tenantId, "TENANT");
      uuid(id, "ORDER");
      const transactionId = text(externalTransactionID, "EXTERNAL_TRANSACTION_ID", 128);
      if (!TRANSACTION.test(transactionId)) throw new Error("EXTERNAL_TRANSACTION_ID_INVALID");
      const product = text(productCode, "PRODUCT_CODE", 96);
      const subject = text(subjectId, "SUBJECT_ID", 256);
      const term = positiveInteger(entitlementSeconds, "ENTITLEMENT_SECONDS");
      const amount = positiveInteger(amountCents, "AMOUNT_CENTS");
      if (currency !== "ZAR") throw new Error("PAYMENT_CURRENCY_UNSUPPORTED");

      return inTenantTransaction(tenantId, async client => {
        const inserted = await client.query(
          "INSERT INTO iza_tv.payment_orders " +
          "(id,tenant_id,provider,external_transaction_id,product_code,subject_id,entitlement_seconds,amount_cents,currency,state) " +
          "VALUES ($1::uuid,$2::uuid,'ikhokha',$3,$4,$5,$6,$7,'ZAR','pending') " +
          "ON CONFLICT (tenant_id,provider,external_transaction_id) DO NOTHING " +
          "RETURNING id,tenant_id,provider,external_transaction_id,paylink_id,paylink_url,product_code,subject_id,entitlement_seconds,amount_cents,currency,state,paid_at",
          [id, tenantId, transactionId, product, subject, term, amount]
        );
        if (inserted.rowCount === 1) return mapOrder(inserted.rows[0]);
        const existing = await selectOrder(client, tenantId, transactionId, true);
        if (!existing || existing.product_code !== product || existing.subject_id !== subject ||
            Number(existing.entitlement_seconds) !== term || Number(existing.amount_cents) !== amount ||
            existing.currency !== "ZAR") {
          throw new Error("PAYMENT_ORDER_IDEMPOTENCY_CONFLICT");
        }
        return mapOrder(existing);
      });
    },

    async attachPaylink({ tenantId, externalTransactionID, paylinkID, paylinkUrl } = {}) {
      uuid(tenantId, "TENANT");
      const transactionId = text(externalTransactionID, "EXTERNAL_TRANSACTION_ID", 128);
      const linkId = text(paylinkID, "PAYLINK_ID", 256);
      const linkUrl = text(paylinkUrl, "PAYLINK_URL", 2048);
      const parsedLink = new URL(linkUrl);
      if (parsedLink.protocol !== "https:" || parsedLink.hostname !== "securepay.ikhokha.red" || parsedLink.username || parsedLink.password) {
        throw new Error("PAYMENT_PAYLINK_URL_INVALID");
      }
      return inTenantTransaction(tenantId, async client => {
        const updated = await client.query(
          "UPDATE iza_tv.payment_orders SET paylink_id=$3,paylink_url=$4,updated_at=$5::timestamptz " +
          "WHERE tenant_id=$1::uuid AND provider='ikhokha' AND external_transaction_id=$2 " +
          "AND state='pending' AND (paylink_id IS NULL OR (paylink_id=$3 AND paylink_url=$4)) " +
          "RETURNING id,tenant_id,provider,external_transaction_id,paylink_id,paylink_url,product_code,subject_id,entitlement_seconds,amount_cents,currency,state,paid_at",
          [tenantId, transactionId, linkId, linkUrl, now().toISOString()]
        );
        if (updated.rowCount === 1) return mapOrder(updated.rows[0]);
        const existing = await selectOrder(client, tenantId, transactionId, true);
        if (existing?.paylink_id === linkId && existing.paylink_url === linkUrl && existing.state === "pending") return mapOrder(existing);
        throw new Error("PAYMENT_PAYLINK_ATTACH_CONFLICT");
      });
    },

    async lookupOrder(tenantId, externalTransactionID) {
      uuid(tenantId, "TENANT");
      const transactionId = text(externalTransactionID, "EXTERNAL_TRANSACTION_ID", 128);
      return inTenantTransaction(tenantId, async client => {
        const row = await selectOrder(client, tenantId, transactionId);
        return row ? mapOrder(row) : null;
      });
    },

    async recordVerifiedPaymentEvent({ tenantId, event } = {}) {
      uuid(tenantId, "TENANT");
      if (!event || event.provider !== "ikhokha" || event.signatureVerified !== true ||
          !["SUCCESS", "FAILURE"].includes(event.providerStatus) ||
          !["paid", "failed"].includes(event.status)) {
        throw new Error("PAYMENT_EVENT_NOT_VERIFIED");
      }
      const transactionId = text(event.externalTransactionID, "EXTERNAL_TRANSACTION_ID", 128);
      const linkId = text(event.paylinkID, "PAYLINK_ID", 256);
      const responseCode = text(event.responseCode, "RESPONSE_CODE", 32);
      const isPaid = event.status === "paid";
      if ((isPaid && (event.providerStatus !== "SUCCESS" || event.confirmedBy !== "ikhokha-status-api")) ||
          (!isPaid && event.providerStatus !== "FAILURE")) {
        throw new Error("PAYMENT_EVENT_STATE_MISMATCH");
      }
      const amount = positiveInteger(event.amountCents, "AMOUNT_CENTS");
      if (event.currency !== "ZAR") throw new Error("PAYMENT_CURRENCY_UNSUPPORTED");
      const receivedAt = now();
      if (!(receivedAt instanceof Date) || !Number.isFinite(receivedAt.getTime())) {
        throw new Error("PAYMENT_STORE_CLOCK_INVALID");
      }
      const eventPayload = {
        provider: "ikhokha", externalTransactionID: transactionId, paylinkID: linkId,
        providerStatus: event.providerStatus, responseCode, status: event.status,
        amountCents: amount, currency: "ZAR", confirmedBy: event.confirmedBy || null
      };
      const payloadHash = createHash("sha256").update(JSON.stringify(eventPayload)).digest("hex");
      const eventKey = [linkId, event.providerStatus, responseCode, event.status].join(":");

      return inTenantTransaction(tenantId, async client => {
        const order = await selectOrder(client, tenantId, transactionId, true);
        if (!order || order.paylink_id !== linkId || order.currency !== "ZAR" ||
            Number(order.amount_cents) !== amount) {
          throw new Error("PAYMENT_EVENT_ORDER_MISMATCH");
        }
        if (isPaid && !["pending", "paid"].includes(order.state)) {
          throw new Error("PAYMENT_ORDER_TERMINAL_STATE");
        }
        if (!isPaid && !["pending", "failed", "paid", "refunded"].includes(order.state)) {
          throw new Error("PAYMENT_ORDER_TERMINAL_STATE");
        }

        const eventId = randomUUID();
        const inserted = await client.query(
          "INSERT INTO iza_tv.payment_events " +
          "(id,tenant_id,payment_order_id,provider,event_key,provider_status,response_code,signature_verified,status_confirmed,amount_cents,payload_sha256,received_at,details) " +
          "VALUES ($1::uuid,$2::uuid,$3::uuid,'ikhokha',$4,$5,$6,true,$7,$8,$9,$10::timestamptz,$11::jsonb) " +
          "ON CONFLICT (tenant_id,provider,event_key) DO NOTHING RETURNING id",
          [eventId, tenantId, order.id, eventKey, event.providerStatus, responseCode,
            isPaid, amount, payloadHash, receivedAt.toISOString(), JSON.stringify({ confirmedBy: event.confirmedBy || null })]
        );
        if (inserted.rowCount === 0) {
          const duplicate = await client.query(
            "SELECT payload_sha256 FROM iza_tv.payment_events WHERE tenant_id=$1::uuid AND provider='ikhokha' AND event_key=$2",
            [tenantId, eventKey]
          );
          if (duplicate.rowCount !== 1 || duplicate.rows[0].payload_sha256 !== payloadHash) {
            throw new Error("PAYMENT_EVENT_IDEMPOTENCY_CONFLICT");
          }
          return { state: order.state, duplicate: true, entitlementCreated: false };
        }

        const nextState = isPaid ? "paid" : (order.state === "pending" ? "failed" : order.state);
        const updated = await client.query(
          "UPDATE iza_tv.payment_orders SET state=$3,paid_at=CASE WHEN $3='paid' THEN COALESCE(paid_at,$4::timestamptz) ELSE paid_at END,updated_at=$4::timestamptz " +
          "WHERE tenant_id=$1::uuid AND id=$2::uuid RETURNING state",
          [tenantId, order.id, nextState, receivedAt.toISOString()]
        );
        if (updated.rowCount !== 1) throw new Error("PAYMENT_ORDER_UPDATE_FAILED");

        let entitlementCreated = false;
        if (isPaid) {
          const startsAt = receivedAt;
          const endsAt = new Date(startsAt.getTime() + Number(order.entitlement_seconds) * 1000);
          if (!Number.isFinite(endsAt.getTime())) throw new Error("ENTITLEMENT_TERM_INVALID");
          const entitlement = await client.query(
            "INSERT INTO iza_tv.entitlements " +
            "(id,tenant_id,payment_order_id,subject_id,product_code,state,starts_at,ends_at) " +
            "VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,'active',$6::timestamptz,$7::timestamptz) " +
            "ON CONFLICT (tenant_id,payment_order_id,product_code) DO NOTHING RETURNING id",
            [randomUUID(), tenantId, order.id, order.subject_id, order.product_code, startsAt.toISOString(), endsAt.toISOString()]
          );
          entitlementCreated = entitlement.rowCount === 1;
        }
        return { state: nextState, duplicate: false, entitlementCreated };
      });
    }
  });
}
