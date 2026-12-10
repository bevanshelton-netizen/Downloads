import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvIkhokhaCheckout } from "./ikhokha-checkout.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const baseOrder = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  externalTransactionID: "order_12345678",
  productCode: "monthly-basic",
  amountCents: 12900,
  currency: "ZAR",
  status: "pending"
};

function setup({ existingPaylink = false } = {}) {
  const calls = [];
  const order = {
    ...baseOrder,
    paylinkID: existingPaylink ? "paylink-123" : null,
    paylinkUrl: existingPaylink ? "https://securepay.ikhokha.red/paylink-123" : null
  };
  const paymentStore = {
    async createPendingOrder(args) {
      calls.push(["create-order", args]);
      return { ...order, ...args };
    },
    async attachPaylink(args) {
      calls.push(["attach-paylink", args]);
      return { ...order, paylinkID: args.paylinkID, paylinkUrl: args.paylinkUrl };
    },
    async lookupOrder(id) {
      calls.push(["lookup", id]);
      return { provider: "ikhokha", externalTransactionID: id, paylinkID: "paylink-123", amountCents: 12900, currency: "ZAR" };
    },
    async recordVerifiedPaymentEvent(args) {
      calls.push(["record", args]);
      return { state: "paid" };
    }
  };
  const paymentAdapter = {
    async createPaymentLink(args) {
      calls.push(["provider-create", args]);
      return { paylinkID: "paylink-123", paylinkUrl: "https://securepay.ikhokha.red/paylink-123" };
    },
    async processVerifiedWebhook(args) {
      calls.push(["provider-webhook", args]);
      const order = await args.lookupOrder("order_12345678");
      await args.recordPayment({
        provider: "ikhokha", externalTransactionID: order.externalTransactionID,
        paylinkID: order.paylinkID, amountCents: order.amountCents, currency: "ZAR",
        providerStatus: "SUCCESS", responseCode: "00", status: "paid",
        confirmedBy: "ikhokha-status-api"
      });
      return { state: "paid" };
    }
  };
  return { calls, checkout: createIzaTvIkhokhaCheckout({ tenantId, paymentStore, paymentAdapter }) };
}

test("checkout persists a pending order before creating and attaching the iKhokha paylink", async () => {
  const { calls, checkout } = setup();
  const result = await checkout.createCheckout({
    externalTransactionID: "order_12345678",
    productCode: "monthly-basic",
    subjectId: "auth-subject-1",
    entitlementSeconds: 2592000,
    amountCents: 12900
  });
  assert.equal(result.status, "pending");
  assert.equal(result.paylinkID, "paylink-123");
  assert.deepEqual(calls.map(item => item[0]), ["create-order", "provider-create", "attach-paylink"]);
  assert.equal(calls[1][1].amountCents, 12900);
});

test("checkout reuses a persisted paylink instead of creating another provider payment", async () => {
  const { calls, checkout } = setup({ existingPaylink: true });
  const result = await checkout.createCheckout({
    externalTransactionID: "order_12345678",
    productCode: "monthly-basic",
    subjectId: "auth-subject-1",
    entitlementSeconds: 2592000,
    amountCents: 12900
  });
  assert.equal(result.paylinkID, "paylink-123");
  assert.equal(calls.some(item => item[0] === "provider-create"), false);
});

test("callback orchestration routes order lookup and verified payment recording through the tenant store", async () => {
  const { calls, checkout } = setup();
  const result = await checkout.processCallback({ body: { paylinkID: "paylink-123" }, headers: { "ik-appid": "app" } });
  assert.equal(result.state, "paid");
  assert.deepEqual(calls.map(item => item[0]), ["provider-webhook", "lookup", "record"]);
  assert.equal(calls[2][1].tenantId, tenantId);
  assert.equal(calls[2][1].event.signatureVerified, true);
});

test("checkout refuses missing store or provider dependencies", () => {
  assert.throws(() => createIzaTvIkhokhaCheckout({ tenantId }), /DEPENDENCIES_REQUIRED/);
});
