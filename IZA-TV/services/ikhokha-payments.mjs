import { createHmac, timingSafeEqual } from "node:crypto";

const API_ORIGIN = "https://api.ikhokha.com";
const PAYMENT_PATH = "/public-api/v1/api/payment";
const STATUS_PATH = "/public-api/v1/api/getStatus/external";

function requiredText(value, label, max = 512) {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\0")) {
    throw new Error(label + "_INVALID");
  }
  return value.trim();
}

function httpsUrl(value, label, { noQuery = false } = {}) {
  let parsed;
  try { parsed = new URL(requiredText(value, label)); }
  catch { throw new Error(label + "_INVALID"); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash ||
      (noQuery && parsed.search)) throw new Error(label + "_MUST_BE_HTTPS");
  return parsed;
}

function escapeForIpaySignature(value) {
  return value.replace(/[\\"']/g, "\\$&").replace(/\u0000/g, "\\0");
}

function signature(secret, payload) {
  return createHmac("sha256", secret).update(escapeForIpaySignature(payload), "utf8").digest("hex");
}

function readHeader(headers, name) {
  if (headers && typeof headers.get === "function") return headers.get(name);
  return headers?.[name] ?? headers?.[name.toLowerCase()] ?? headers?.[name.toUpperCase()];
}

function safeEqualHex(expected, supplied) {
  if (typeof supplied !== "string" || !/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(supplied, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function parseJsonResponse(response, label) {
  return response.json().catch(() => { throw new Error(label + "_JSON_INVALID"); });
}

export function createIkhokhaPaymentAdapter({
  appId,
  appSecret,
  requesterUrl,
  callbackUrl,
  successPageUrl,
  failurePageUrl,
  cancelUrl,
  externalEntityId,
  mode = "live",
  fetchImpl = fetch
} = {}) {
  const applicationId = requiredText(appId, "IKHOKHA_APP_ID", 256);
  const secret = requiredText(appSecret, "IKHOKHA_APP_SECRET", 512);
  if (typeof fetchImpl !== "function") throw new Error("IKHOKHA_FETCH_REQUIRED");
  const requester = httpsUrl(requesterUrl, "IKHOKHA_REQUESTER_URL");
  const callback = httpsUrl(callbackUrl, "IKHOKHA_CALLBACK_URL", { noQuery: true });
  const success = httpsUrl(successPageUrl, "IKHOKHA_SUCCESS_URL");
  const failure = httpsUrl(failurePageUrl, "IKHOKHA_FAILURE_URL");
  const cancel = httpsUrl(cancelUrl, "IKHOKHA_CANCEL_URL");
  const transactionMode = requiredText(mode, "IKHOKHA_MODE", 32);
  const entity = externalEntityId == null ? null : requiredText(externalEntityId, "IKHOKHA_EXTERNAL_ENTITY_ID", 256);

  async function signedRequest({ path, bodyText = "", method = "GET" }) {
    const response = await fetchImpl(API_ORIGIN + path, {
      method,
      redirect: "error",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "IK-APPID": applicationId,
        "IK-SIGN": signature(secret, path + bodyText)
      },
      ...(method === "POST" ? { body: bodyText } : {})
    });
    const data = await parseJsonResponse(response, "IKHOKHA_RESPONSE");
    if (!response.ok) throw new Error("IKHOKHA_HTTP_" + response.status);
    return data;
  }

  async function createPaymentLink({
    externalTransactionID,
    amountCents,
    description,
    paymentReference
  } = {}) {
    const transactionId = requiredText(externalTransactionID, "IKHOKHA_TRANSACTION_ID", 128);
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(transactionId)) throw new Error("IKHOKHA_TRANSACTION_ID_INVALID");
    if (!Number.isSafeInteger(amountCents) || amountCents < 1) throw new Error("IKHOKHA_AMOUNT_CENTS_INVALID");
    const body = {
      entityID: applicationId,
      amount: amountCents,
      currency: "ZAR",
      requesterUrl: requester.toString(),
      mode: transactionMode,
      externalTransactionID: transactionId,
      urls: {
        callbackUrl: callback.toString(),
        successPageUrl: success.toString(),
        failurePageUrl: failure.toString(),
        cancelUrl: cancel.toString()
      }
    };
    if (entity) body.externalEntityID = entity;
    if (description != null) body.description = requiredText(description, "IKHOKHA_DESCRIPTION", 128);
    if (paymentReference != null) body.paymentReference = requiredText(paymentReference, "IKHOKHA_PAYMENT_REFERENCE", 20);

    const bodyText = JSON.stringify(body);
    const data = await signedRequest({ path: PAYMENT_PATH, bodyText, method: "POST" });
    if (data.responseCode !== "00" || data.externalTransactionID !== transactionId ||
        typeof data.paylinkID !== "string" || !data.paylinkID.trim()) {
      throw new Error("IKHOKHA_PAYMENT_LINK_REJECTED");
    }
    const paylink = httpsUrl(data.paylinkUrl, "IKHOKHA_PAYLINK_URL");
    if (paylink.hostname !== "securepay.ikhokha.red") throw new Error("IKHOKHA_PAYLINK_HOST_INVALID");
    return {
      provider: "ikhokha",
      externalTransactionID: transactionId,
      paylinkID: data.paylinkID,
      paylinkUrl: paylink.toString(),
      amountCents,
      currency: "ZAR",
      status: "pending"
    };
  }

  async function getPaymentStatus(externalTransactionID) {
    const transactionId = requiredText(externalTransactionID, "IKHOKHA_TRANSACTION_ID", 128);
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(transactionId)) throw new Error("IKHOKHA_TRANSACTION_ID_INVALID");
    const path = STATUS_PATH + "?externalReference=" + encodeURIComponent(transactionId);
    const data = await signedRequest({ path, method: "GET" });
    return data;
  }

  function verifyWebhook({ body, headers } = {}) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("IKHOKHA_WEBHOOK_BODY_INVALID");
    if (readHeader(headers, "ik-appid") !== applicationId) throw new Error("IKHOKHA_WEBHOOK_APP_ID_MISMATCH");
    const signatureHeader = readHeader(headers, "ik-sign");
    const signedBody = { ...body };
    delete signedBody.text;
    const expected = signature(secret, callback.pathname + JSON.stringify(signedBody));
    if (!safeEqualHex(expected, signatureHeader)) throw new Error("IKHOKHA_WEBHOOK_SIGNATURE_INVALID");
    if (typeof body.paylinkID !== "string" || !body.paylinkID.trim() ||
        typeof body.externalTransactionID !== "string" ||
        !/^[A-Za-z0-9_-]{8,128}$/.test(body.externalTransactionID) ||
        !["SUCCESS", "FAILURE"].includes(body.status) ||
        typeof body.responseCode !== "string") {
      throw new Error("IKHOKHA_WEBHOOK_FIELDS_INVALID");
    }
    return {
      provider: "ikhokha",
      paylinkID: body.paylinkID,
      externalTransactionID: body.externalTransactionID,
      providerStatus: body.status,
      responseCode: body.responseCode
    };
  }

  async function processVerifiedWebhook({ body, headers, lookupOrder, recordPayment } = {}) {
    if (typeof lookupOrder !== "function" || typeof recordPayment !== "function") {
      throw new Error("IKHOKHA_WEBHOOK_PERSISTENCE_REQUIRED");
    }
    const event = verifyWebhook({ body, headers });
    const order = await lookupOrder(event.externalTransactionID);
    if (!order || order.provider !== "ikhokha" ||
        order.externalTransactionID !== event.externalTransactionID ||
        order.paylinkID !== event.paylinkID ||
        order.currency !== "ZAR" || !Number.isSafeInteger(order.amountCents) || order.amountCents < 1) {
      throw new Error("IKHOKHA_WEBHOOK_ORDER_MISMATCH");
    }

    if (event.providerStatus === "FAILURE") {
      await recordPayment({ ...event, amountCents: order.amountCents, currency: "ZAR", status: "failed" });
      return { state: "failed", externalTransactionID: event.externalTransactionID };
    }

    if (event.responseCode !== "00") throw new Error("IKHOKHA_WEBHOOK_RESPONSE_CODE_INVALID");
    const status = await getPaymentStatus(event.externalTransactionID);
    if (status.paylinkID !== event.paylinkID || status.status !== "PAID" ||
        status.amount !== order.amountCents) {
      throw new Error("IKHOKHA_PAYMENT_NOT_CONFIRMED");
    }
    await recordPayment({
      ...event,
      amountCents: order.amountCents,
      currency: "ZAR",
      status: "paid",
      confirmedBy: "ikhokha-status-api"
    });
    return { state: "paid", externalTransactionID: event.externalTransactionID };
  }

  return Object.freeze({ createPaymentLink, getPaymentStatus, verifyWebhook, processVerifiedWebhook });
}
