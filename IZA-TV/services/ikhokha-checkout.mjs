import { randomUUID } from "node:crypto";

/**
 * Server-only checkout orchestration. tenantId must be derived from verified
 * authentication context; price and entitlement term must come from the
 * server-side product catalogue, never from browser-supplied values.
 */
export function createIzaTvIkhokhaCheckout({ tenantId, paymentStore, paymentAdapter } = {}) {
  if (typeof tenantId !== "string" || !tenantId.trim() ||
      !paymentStore?.createPendingOrder || !paymentStore?.attachPaylink ||
      !paymentStore?.lookupOrder || !paymentStore?.recordVerifiedPaymentEvent ||
      !paymentAdapter?.createPaymentLink || !paymentAdapter?.processVerifiedWebhook) {
    throw new Error("IZA_TV_CHECKOUT_DEPENDENCIES_REQUIRED");
  }

  return Object.freeze({
    async createCheckout({
      externalTransactionID = randomUUID(),
      productCode,
      subjectId,
      entitlementSeconds,
      amountCents
    } = {}) {
      const order = await paymentStore.createPendingOrder({
        tenantId, externalTransactionID, productCode, subjectId,
        entitlementSeconds, amountCents, currency: "ZAR"
      });
      if (order.paylinkID && order.paylinkUrl) {
        return {
          orderId: order.id,
          externalTransactionID: order.externalTransactionID,
          paylinkID: order.paylinkID,
          paylinkUrl: order.paylinkUrl,
          amountCents: order.amountCents,
          currency: "ZAR",
          status: order.status
        };
      }

      // If link creation succeeds but persistence fails, do not silently create
      // another provider link. The pending order remains available for reconciliation.
      const link = await paymentAdapter.createPaymentLink({
        externalTransactionID: order.externalTransactionID,
        amountCents: order.amountCents,
        description: order.productCode,
        paymentReference: order.id.slice(0, 20)
      });
      const saved = await paymentStore.attachPaylink({
        tenantId,
        externalTransactionID: order.externalTransactionID,
        paylinkID: link.paylinkID,
        paylinkUrl: link.paylinkUrl
      });
      return {
        orderId: saved.id,
        externalTransactionID: saved.externalTransactionID,
        paylinkID: saved.paylinkID,
        paylinkUrl: saved.paylinkUrl,
        amountCents: saved.amountCents,
        currency: "ZAR",
        status: saved.status
      };
    },

    processCallback({ body, headers } = {}) {
      return paymentAdapter.processVerifiedWebhook({
        body,
        headers,
        lookupOrder: externalTransactionID => paymentStore.lookupOrder(tenantId, externalTransactionID),
        recordPayment: event => paymentStore.recordVerifiedPaymentEvent({
          tenantId,
          event: { ...event, signatureVerified: true }
        })
      });
    }
  });
}
