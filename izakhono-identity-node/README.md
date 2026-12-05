# IZAKHONO Identity Node

Node-native identity API foundation for first-party IZAKHONO applications.

## Current endpoints

- `GET /health` — service health.
- `POST /v1/admin/users` — operator-key-protected user provisioning; no public registration.
- `POST /v1/auth/login` — password login; issues an HttpOnly, SameSite=Strict session cookie.
- `POST /v1/sessions/introspect` — Studio-service-authenticated session validation.
- `POST /v1/auth/logout` — server-side session revocation.
- `POST /v1/admin/users/disable` — disable user and revoke grants/sessions.

Passwords are stored as Node scrypt hashes; session tokens are random and only their SHA-256 hashes are stored. SQLite uses WAL and foreign keys. Login has a per-IP/login attempt limit and a dummy password hash for unknown accounts. Security events are persisted without credentials.

## Required configuration

- `IZAKHONO_IDENTITY_ADMIN_KEY` — random operator key, at least 32 characters.
- `IDENTITY_STUDIO_CLIENT_SECRET` — random Studio-to-Identity service credential, at least 32 characters.
- `IDENTITY_PUBLIC_ORIGIN` — exact browser-facing origin. HTTPS is mandatory outside localhost.
- `IZAKHONO_IDENTITY_DB` — persistent SQLite file path.
- `IDENTITY_COOKIE_SECURE` — defaults to true; set false only for local HTTP development.

Never put these secrets in source control or browser code.

## Same-origin integration requirement

The browser-facing Identity routes must be reverse-proxied under the Studio origin (or another explicitly approved first-party origin), with the original Host and Origin headers preserved. The session cookie is host-only and HttpOnly. Do not rely on third-party cookies or expose the Identity service directly to the browser on a separate unrelated origin.

Studio must forward the opaque cookie to `/v1/sessions/introspect` using its server-side service credential. It must fail closed on any non-200 response, timeout or malformed principal. The AI Gateway machine key remains separate and is never sent to the browser.

## Run

Node.js 22.5 or newer:

```bash
npm run start
```

For local development, set `IDENTITY_PUBLIC_ORIGIN=http://127.0.0.1:<port>` and `IDENTITY_COOKIE_SECURE=false`. Use random local secrets. Do not use those settings in production.

## Status

Code foundation only. No runtime host, DNS, TLS, persistent production database, secret store, backup/restore or Studio introspection integration has been accepted yet. Do not enable customer login or call this live until those gates pass.
