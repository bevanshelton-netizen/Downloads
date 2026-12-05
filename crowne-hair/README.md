# CROWNÉ Hair by Netty

Luxury hair and beauty commerce platform under the IZAKHONO portfolio.

## Runtime

- Node.js 24 HTTP service, containerised and prepared for the IZAKHONO-owned runtime. It is not described as owner-deployed until a persistent approved host is verified.
- Health endpoint: `/api/health`.
- Public configuration endpoint: `/api/config`.
- Container binds to `0.0.0.0:8080`.
- Payment is disabled by default. The site remains reservation-first until the merchant gateway origin, host, application key and explicit direct-checkout flag are configured and verified.
- No checkout is described as live until a real merchant-authorised test transaction and callback reconciliation pass.

## Build and validation

The CI workflow builds the container, starts it on an ephemeral test runner, checks the health and public configuration endpoints, and confirms checkout remains disabled by default.

The IZAKHONO Alpha workflow prepares the same container for the owned runtime path. A successful Alpha build is not a production deployment; production requires a persistent approved execution host and verified DNS/TLS.
