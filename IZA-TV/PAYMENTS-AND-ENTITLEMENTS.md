# IZA-TV Payments and Entitlements

**Provider:** iKhokha iK Pay API only  
**Currency:** ZAR  
**Status:** adapter source and tests in progress; no merchant credentials, production callback, database ledger or live checkout has been connected.

## Integration boundary

IZA-TV uses its own merchant application credentials and payment ledger. Do not reuse KORA, YHVH Gospel TV, Allegro Vibez, Ubuntu Folk or another brand's merchant credentials, customer records, orders or entitlements. The payment adapter is server-side only. Never expose the application secret in browser code, source control, client logs or public configuration.

Official provider documentation: https://developer.ikhokha.com/overview

## Implemented adapter

`services/ikhokha-payments.mjs` provides:

- Server-side iK Pay payment-link creation with ZAR amounts represented as integer cents.
- HMAC-SHA256 request signing over the API path plus the exact serialized JSON body, using `IK-APPID` and `IK-SIGN`.
- Strict HTTPS callback/return URL validation and a trusted iKhokha secure-payment hostname check.
- Callback application-ID and HMAC signature verification using a timing-safe comparison.
- Verified callback-to-order matching by external transaction ID and paylink ID.
- Independent provider status lookup after a SUCCESS callback. The order is recorded as paid only when the provider reports `PAID` and the returned amount matches the stored order amount.
- Failure callbacks are recorded only after signature and order matching.
- No entitlement is granted by the browser return URL or an unverified callback.

The adapter is dependency-injected. A production backend must supply the merchant credentials, secure URLs, fetch implementation, order lookup and durable payment recorder.

## Required backend persistence contract

Before accepting payments, implement a dedicated IZA-TV payment ledger with at least:

- Unique `external_transaction_id` for each order.
- Unique provider `paylink_id` where present.
- Expected `amount_cents`, `currency`, customer/order reference and product/plan identifier.
- Provider, provider status, callback verification time, independent status-confirmation time and audit metadata.
- A unique idempotency key for each provider event or payment transition.
- An entitlement record linked to the paid order, with start/end times and revocation state.

The order must be created before requesting a pay link. Persist the returned paylink ID before presenting the URL to the customer. Callback handling must be transactional and idempotent. Duplicate callbacks must not create duplicate ledger entries or extend an entitlement twice.

## Payment state rules

1. A new order is `pending`.
2. A payment-link response creates a pending provider reference; it is not proof of payment.
3. A signed FAILURE callback may record a failed attempt after matching the stored order and paylink.
4. A signed SUCCESS callback triggers an independent iKhokha status lookup.
5. Only a matching `PAID` status and exact expected amount may transition the order to paid.
6. The entitlement service may activate access only after the durable paid transition commits.
7. A failed status lookup, amount mismatch, missing order, wrong paylink, invalid signature or database failure leaves access inactive and returns a retryable/error state.

The iKhokha documentation describes the payment-link callback and external status endpoint. The adapter's mocked tests do not establish that merchant credentials work, that a live payment succeeds, or that the production webhook is reachable.

## Merchant setup required before live checkout

Store these values only in the dedicated server runtime's secret manager:

- `IKHOKHA_APP_ID`
- `IKHOKHA_APP_SECRET`
- `IKHOKHA_MODE` (set explicitly; do not rely on an implicit live default)
- `IZA_TV_REQUESTER_URL`
- `IZA_TV_CALLBACK_URL`
- `IZA_TV_PAYMENT_SUCCESS_URL`
- `IZA_TV_PAYMENT_FAILURE_URL`
- `IZA_TV_PAYMENT_CANCEL_URL`

Generate the iK Pay API application key and secret in the IZA-TV merchant's iK Dashboard under Integrations → Payment API. The merchant account must be approved for online payments. Do not copy another IZAKHONO brand's credentials.

## Not implemented or verified

- Production payment API credentials and merchant approval.
- Dedicated database order/payment ledger and idempotent entitlement transaction.
- Public HTTPS callback route with request-size limits, rate controls and operational alerting.
- A real iKhokha test/live transaction and verified callback.
- Refund, chargeback and reconciliation operations.
- Recurring automatic card billing. A monthly plan must not be represented as auto-renewing until a separately approved recurring-payment capability is verified.
