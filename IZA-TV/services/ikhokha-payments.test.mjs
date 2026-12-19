import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createIkhokhaPaymentAdapter } from "./ikhokha-payments.mjs";

const appId = "TEST-APP-ID";
const appSecret = "test-secret-do-not-use";
const config = {
  appId, appSecret, mode: "live",
  requesterUrl: "https://iza-tv.example/checkout",
  callbackUrl: "https://iza-tv.example/api/payments/ikhokha/callback",
  successPageUrl: "https://iza-tv.example/payment/success",
  failurePageUrl: "https://iza-tv.example/payment/failure",
  cancelUrl: "https://iza-tv.example/payment/cancel"
};
const transactionId = "order_12345678";

function escapePayload(value) {
  return value.replace(/[\\"']/g, "\\$&").replace(/\u0000/g, "\\0");
}
function sign(payload) {
  return createHmac("sha256", appSecret).update(escapePayload(payload), "utf8").digest("hex");
}
function webhook(body) {
  const signedBody = { ...body };
  delete signedBody.text;
  return {
    body,
    headers: {
      "ik-appid": appId,
      "ik-sign": sign("/api/payments/ikhokha/callback" + JSON.stringify(signedBody))
    }
  };
}

test("creates a signed ZAR payment link using cents and an external transaction ID", async () => {
  let request;
  const adapter = createIkhokhaPaymentAdapter({
    ...config,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true, status: 200,
        json: async () => ({
          responseCode: "00", externalTransactionID: transactionId,
          paylinkID: "paylink-123", paylinkUrl: "https://securepay.ikhokha.red/paylink-123"
        })
      };
    }
  });
  const result = await adapter.createPaymentLink({
    externalTransactionID: transactionId, amountCents: 12900,
    description: "IZA-TV monthly subscription"
  });
  assert.equal(result.status, "pending");
  assert.equal(result.amountCents, 12900);
  assert.equal(result.currency, "ZAR");
  assert.equal(request.url, "https://api.ikhokha.com/public-api/v1/api/payment");
  assert.equal(request.options.method, "POST");
  const body = JSON.parse(request.options.body);
  assert.equal(body.amount, 12900);
  assert.equal(body.currency, "ZAR");
  assert.equal(body.entityID, appId);
  assert.equal(request.options.headers["IK-APPID"], appId);
  assert.equal(request.options.headers["IK-SIGN"], sign("/public-api/v1/api/payment" + request.options.body));
  assert.equal(request.options.redirect, "error");
});

test("rejects unsafe paylink destinations and provider response mismatches", async () => {
  const adapter = createIkhokhaPaymentAdapter({
    ...config,
    fetchImpl: async () => ({
      ok: true, status: 200,
      json: async () => ({
        responseCode: "00", externalTransactionID: transactionId,
        paylinkID: "p1", paylinkUrl: "https://attacker.example/pay"
      })
    })
  });
  await assert.rejects(adapter.createPaymentLink({
    externalTransactionID: transactionId, amountCents: 100
  }), /PAYLINK_HOST_INVALID/);
});

test("validates amount and transaction identifiers before calling the provider", async () => {
  let calls = 0;
  const adapter = createIkhokhaPaymentAdapter({ ...config, fetchImpl: async () => { calls++; } });
  await assert.rejects(adapter.createPaymentLink({ externalTransactionID: "short", amountCents: 100 }), /TRANSACTION_ID_INVALID/);
  await assert.rejects(adapter.createPaymentLink({ externalTransactionID: transactionId, amountCents: 1.5 }), /AMOUNT_CENTS_INVALID/);
  assert.equal(calls, 0);
});

test("verifies iKhokha callback signature and rejects app ID or payload tampering", () => {
  const adapter = createIkhokhaPaymentAdapter({ ...config, fetchImpl: async () => { throw new Error("not used"); } });
  const event = {
    paylinkID: "paylink-123", status: "SUCCESS",
    externalTransactionID: transactionId, responseCode: "00", text: "unsigned diagnostic field"
  };
  const signed = webhook(event);
  assert.equal(adapter.verifyWebhook(signed).providerStatus, "SUCCESS");
  assert.throws(() => adapter.verifyWebhook({
    body: event, headers: { ...signed.headers, "ik-appid": "wrong-app" }
  }), /APP_ID_MISMATCH/);
  assert.throws(() => adapter.verifyWebhook({
    body: { ...event, responseCode: "99" }, headers: signed.headers
  }), /SIGNATURE_INVALID/);
});

test("records a payment only after signed callback and provider status confirmation", async () => {
  const calls = [];
  const adapter = createIkhokhaPaymentAdapter({
    ...config,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true, status: 200,
        json: async () => ({
          paylinkID: "paylink-123", status: "PAID", amount: 12900
        })
      };
    }
  });
  const event = webhook({
    paylinkID: "paylink-123", status: "SUCCESS",
    externalTransactionID: transactionId, responseCode: "00"
  });
  let recorded;
  const result = await adapter.processVerifiedWebhook({
    ...event,
    lookupOrder: async id => ({
      provider: "ikhokha", externalTransactionID: id,
      paylinkID: "paylink-123", amountCents: 12900, currency: "ZAR"
    }),
    recordPayment: async value => { recorded = value; }
  });
  assert.equal(result.state, "paid");
  assert.equal(recorded.status, "paid");
  assert.equal(recorded.confirmedBy, "ikhokha-status-api");
  assert.equal(calls[0].url,
    "https://api.ikhokha.com/public-api/v1/api/getStatus/external?externalReference=order_12345678");
});

test("does not mark a callback successful when status or amount does not match", async () => {
  const adapter = createIkhokhaPaymentAdapter({
    ...config,
    fetchImpl: async () => ({
      ok: true, status: 200,
      json: async () => ({ paylinkID: "paylink-123", status: "PAID", amount: 12000 })
    })
  });
  const event = webhook({
    paylinkID: "paylink-123", status: "SUCCESS",
    externalTransactionID: transactionId, responseCode: "00"
  });
  let recorded = false;
  await assert.rejects(adapter.processVerifiedWebhook({
    ...event,
    lookupOrder: async id => ({
      provider: "ikhokha", externalTransactionID: id,
      paylinkID: "paylink-123", amountCents: 12900, currency: "ZAR"
    }),
    recordPayment: async () => { recorded = true; }
  }), /PAYMENT_NOT_CONFIRMED/);
  assert.equal(recorded, false);
});

test("requires HTTPS callback URLs without query strings and rejects missing credentials", () => {
  assert.throws(() => createIkhokhaPaymentAdapter({ ...config, appSecret: "" }), /APP_SECRET_INVALID/);
  const withoutMode = { ...config };
  delete withoutMode.mode;
  assert.throws(() => createIkhokhaPaymentAdapter(withoutMode), /MODE_INVALID/);
  assert.throws(() => createIkhokhaPaymentAdapter({
    ...config, callbackUrl: "http://iza-tv.example/callback"
  }), /MUST_BE_HTTPS/);
  assert.throws(() => createIkhokhaPaymentAdapter({
    ...config, callbackUrl: "https://iza-tv.example/callback?token=unsafe"
  }), /MUST_BE_HTTPS/);
});
