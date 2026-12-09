import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvPaymentStore } from "./payment-store.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const externalTransactionID = "order_12345678";
const paylinkID = "paylink-123";
const paylinkUrl = "https://securepay.ikhokha.red/paylink-123";

function fakePool() {
  const state = { order: null, events: new Map(), entitlement: null, calls: [] };
  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, " ").trim();
      state.calls.push(q);
      if (q === "BEGIN" || q === "COMMIT" || q === "ROLLBACK" || q.startsWith("SELECT set_config")) {
        return { rowCount: 0, rows: [] };
      }
      if (q.startsWith("INSERT INTO iza_tv.payment_orders")) {
        if (state.order) return { rowCount: 0, rows: [] };
        state.order = {
          id: params[0], tenant_id: params[1], provider: "ikhokha",
          external_transaction_id: params[2], paylink_id: null, paylink_url: null,
          product_code: params[3], subject_id: params[4],
          entitlement_seconds: params[5], amount_cents: params[6],
          currency: "ZAR", state: "pending", paid_at: null
        };
        return { rowCount: 1, rows: [state.order] };
      }
      if (q.startsWith("SELECT id,tenant_id,provider,external_transaction_id,paylink_id,paylink_url")) {
        const found = state.order && state.order.tenant_id === params[0] &&
          state.order.external_transaction_id === params[1] ? state.order : null;
        return { rowCount: found ? 1 : 0, rows: found ? [found] : [] };
      }
      if (q.startsWith("UPDATE iza_tv.payment_orders SET paylink_id")) {
        if (!state.order || state.order.tenant_id !== params[0] ||
            state.order.external_transaction_id !== params[1] || state.order.state !== "pending" ||
            (state.order.paylink_id && (state.order.paylink_id !== params[2] || state.order.paylink_url !== params[3]))) {
          return { rowCount: 0, rows: [] };
        }
        state.order.paylink_id = params[2];
        state.order.paylink_url = params[3];
        return { rowCount: 1, rows: [state.order] };
      }
      if (q.startsWith("INSERT INTO iza_tv.payment_events")) {
        const key = params[3];
        if (state.events.has(key)) return { rowCount: 0, rows: [] };
        state.events.set(key, { payload_sha256: params[8] });
        return { rowCount: 1, rows: [{ id: params[0] }] };
      }
      if (q.startsWith("SELECT payload_sha256 FROM iza_tv.payment_events")) {
        const event = state.events.get(params[1]);
        return { rowCount: event ? 1 : 0, rows: event ? [event] : [] };
      }
      if (q.startsWith("UPDATE iza_tv.payment_orders SET state=")) {
        if (!state.order || state.order.tenant_id !== params[0] || state.order.id !== params[1]) {
          return { rowCount: 0, rows: [] };
        }
        state.order.state = params[2];
        if (params[2] === "paid" && !state.order.paid_at) state.order.paid_at = params[3];
        return { rowCount: 1, rows: [{ state: state.order.state }] };
      }
      if (q.startsWith("INSERT INTO iza_tv.entitlements")) {
        if (state.entitlement) return { rowCount: 0, rows: [] };
        state.entitlement = {
          id: params[0], tenant_id: params[1], payment_order_id: params[2],
          subject_id: params[3], product_code: params[4],
          starts_at: params[5], ends_at: params[6]
        };
        return { rowCount: 1, rows: [{ id: params[0] }] };
      }
      throw new Error("UNEXPECTED_SQL: " + q);
    },
    release() { state.calls.push("RELEASE"); }
  };
  return { state, pool: { connect: async () => client } };
}

async function pendingOrder(store) {
  await store.createPendingOrder({
    tenantId, id: orderId, externalTransactionID, productCode: "monthly-basic",
    subjectId: "auth-subject-1", entitlementSeconds: 2592000, amountCents: 12900
  });
  await store.attachPaylink({ tenantId, externalTransactionID, paylinkID, paylinkUrl });
}

function successEvent() {
  return {
    provider: "ikhokha", externalTransactionID, paylinkID,
    providerStatus: "SUCCESS", responseCode: "00", amountCents: 12900,
    currency: "ZAR", status: "paid", confirmedBy: "ikhokha-status-api",
    signatureVerified: true
  };
}

test("creates idempotent pending order and attaches a validated paylink", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  const first = await store.createPendingOrder({
    tenantId, id: orderId, externalTransactionID, productCode: "monthly-basic",
    subjectId: "auth-subject-1", entitlementSeconds: 2592000, amountCents: 12900
  });
  const second = await store.createPendingOrder({
    tenantId, id: orderId, externalTransactionID, productCode: "monthly-basic",
    subjectId: "auth-subject-1", entitlementSeconds: 2592000, amountCents: 12900
  });
  assert.equal(first.status, "pending");
  assert.equal(second.externalTransactionID, externalTransactionID);
  const saved = await store.attachPaylink({ tenantId, externalTransactionID, paylinkID, paylinkUrl });
  assert.equal(saved.paylinkUrl, paylinkUrl);
});

test("records only confirmed matching payment and creates one entitlement", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  await pendingOrder(store);
  const result = await store.recordVerifiedPaymentEvent({ tenantId, event: successEvent() });
  assert.deepEqual(result, { state: "paid", duplicate: false, entitlementCreated: true });
  assert.equal(fake.state.order.state, "paid");
  assert.ok(fake.state.order.paid_at);
  assert.equal(fake.state.entitlement.subject_id, "auth-subject-1");
  assert.equal(fake.state.entitlement.product_code, "monthly-basic");
});

test("duplicate provider callback is idempotent and cannot create another entitlement", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  await pendingOrder(store);
  await store.recordVerifiedPaymentEvent({ tenantId, event: successEvent() });
  const duplicate = await store.recordVerifiedPaymentEvent({ tenantId, event: successEvent() });
  assert.equal(duplicate.duplicate, true);
  assert.equal(fake.state.events.size, 1);
  assert.ok(fake.state.entitlement);
});

test("failure callback records failure without granting access", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  await pendingOrder(store);
  const result = await store.recordVerifiedPaymentEvent({
    tenantId,
    event: {
      ...successEvent(), providerStatus: "FAILURE", responseCode: "05",
      status: "failed", confirmedBy: undefined
    }
  });
  assert.equal(result.state, "failed");
  assert.equal(fake.state.order.state, "failed");
  assert.equal(fake.state.entitlement, null);
});

test("rejects unsigned callbacks, mismatched amounts and unsafe paylink hosts", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  await pendingOrder(store);
  await assert.rejects(store.recordVerifiedPaymentEvent({
    tenantId, event: { ...successEvent(), signatureVerified: false }
  }), /NOT_VERIFIED/);
  await assert.rejects(store.recordVerifiedPaymentEvent({
    tenantId, event: { ...successEvent(), amountCents: 1 }
  }), /ORDER_MISMATCH/);
  await assert.rejects(store.attachPaylink({
    tenantId, externalTransactionID, paylinkID: "bad-link",
    paylinkUrl: "https://attacker.example/pay"
  }), /PAYLINK_URL_INVALID/);
});

test("rejects a paid transition without provider status confirmation", async () => {
  const fake = fakePool();
  const store = createIzaTvPaymentStore({ pool: fake.pool });
  await pendingOrder(store);
  await assert.rejects(store.recordVerifiedPaymentEvent({
    tenantId, event: { ...successEvent(), confirmedBy: undefined }
  }), /STATE_MISMATCH/);
  assert.equal(fake.state.order.state, "pending");
});
