# IZAKHONO IDENTITY & ACCESS — V1 BUILD CONTRACT

Status: architecture contract committed; implementation and runtime acceptance remain outstanding.

## Purpose

Provide one IZAKHONO-controlled identity authority for first-party applications, beginning with IZAKHONO Studio and its AI proxy. Identity is a shared platform service; each operating company or product retains its own business records, billing account and commercial permissions.

## Non-negotiable security decisions

1. No public self-service account creation in V1. Accounts are provisioned by an authorised operator until an audited invitation workflow exists.
2. No endpoint may mint a Studio session merely because a caller knows a shared signing secret.
3. Studio browser code never receives the session-signing key, gateway client key, identity admin key, database credentials or provider secrets.
4. The identity authority is the only component allowed to authenticate passwords and issue sessions.
5. Studio must validate session status with the identity authority, not trust a locally fabricated or merely well-formed cookie. Revoked, expired, disabled-user and wrong-audience sessions fail closed.
6. Passwords use a modern memory-hard password hash (Argon2id preferred; scrypt is an acceptable Node-native fallback with explicit parameters and per-user salt). Plaintext passwords are never stored or logged.
7. Session identifiers are cryptographically random, stored only as a one-way hash, short-lived, revocable and rotated after authentication or privilege changes.
8. Cookies are HttpOnly, Secure in production, SameSite=Strict, host-only, and scoped to the narrowest practical path. No token in localStorage.
9. Mutating browser requests require exact Origin validation and CSRF protection. CORS is deny-by-default.
10. Login and provisioning are rate-limited; repeated failures are delayed/blocked and security events are recorded without passwords, session tokens or sensitive request bodies.
11. Admin provisioning requires a separately protected operator credential or upstream administrator identity. No default password, committed secret, public bootstrap route or first-user race condition.
12. Production deployment requires TLS, secret rotation, persistent encrypted backups, restore test, audit review and security regression tests.

## V1 service boundaries

- Identity API: login, session introspection, logout/revocation, operator-only user provisioning, account disable/enable, password reset/rotation.
- Identity database: users, password hashes, sessions, roles, app grants and append-only security audit events.
- Studio: browser UI and application API. It delegates authentication to Identity and does not issue identities.
- Studio AI proxy: checks an active Studio-audience session with Identity on every request before forwarding to the AI Gateway.
- AI Gateway: separate machine credential and model/provider policy; it does not authenticate human users.
- FORTRESS: monitors service health, auth anomalies, rate limits, audit events and secret/configuration drift.

## Minimum data model

- users: immutable id, unique normalised login, password hash, display label, status, created/updated timestamps.
- roles: stable role key and description.
- user_roles: user/role association with explicit scope.
- app_grants: user, application audience, permission and status.
- sessions: random session id hash, user id, audience, issued/expiry timestamps, last-seen timestamp, revoked timestamp, rotation lineage.
- audit_events: event id, timestamp, actor, subject, action, outcome, source metadata and correlation id. Never store raw credentials or session tokens.

## Session rules

- Maximum absolute lifetime: 8 hours for ordinary interactive sessions; shorter sessions may be configured for privileged roles.
- Idle timeout: 30 minutes, refreshed only after successful authenticated activity.
- Studio AI proxy must reject expired, revoked, disabled-user, wrong-audience and insufficient-grant sessions.
- Logout revokes the server-side session before clearing the cookie.
- Password change, account disable and role/grant changes revoke all affected sessions.
- Session rotation creates a new random identifier and revokes the previous identifier atomically.

## Operator provisioning

V1 starts with closed provisioning. An operator credential is held only by a trusted server-side operator process and stored outside source control. Provisioning must:
- require an authenticated operator with an explicit user-management permission;
- validate login format and uniqueness;
- enforce password length and breached/common-password checks where an approved service is available;
- return no password hash or session material;
- emit an audit event;
- never echo a supplied temporary password.

No operator secret or initial user password is included in this repository.

## Integration contract

Studio will be configured with:
- IDENTITY_BASE_URL (HTTPS outside local development);
- IDENTITY_STUDIO_CLIENT_ID;
- IDENTITY_STUDIO_CLIENT_SECRET (server-side only, scoped to session introspection);
- IDENTITY_EXPECTED_ISSUER;
- IDENTITY_EXPECTED_AUDIENCE=izakhono-studio.

The Studio server sends the opaque HttpOnly session cookie to the Identity introspection endpoint over TLS. Identity responds with a minimal authenticated principal and grant set only when the session is active. Studio fails closed on timeout, invalid response, wrong issuer/audience, or unavailable Identity. It does not forward the human session cookie to the AI Gateway; the Gateway receives only its separate server-side machine credential.

## Build and acceptance gates

1. Implement Node service and SQLite migrations with transaction-safe session rotation and revocation.
2. Implement password hashing, operator provisioning, login, introspection, logout and account disable.
3. Implement secure cookie, Origin/CSRF checks, request limits, generic login errors and audit events.
4. Change Studio proxy to require successful Identity introspection; remove trust in locally generated HMAC-only sessions.
5. Add automated tests for login success/failure, unknown user, disabled user, wrong audience, expired/revoked session, logout, rotation, CSRF, Origin mismatch, rate limits, database persistence, and Identity outage fail-closed behaviour.
6. Run security tests and build in CI.
7. Deploy first to an isolated non-production environment; verify TLS, persistence, backups, monitoring and restore.
8. Only then enable real Studio accounts. No production deployment or live-login claim before all gates pass.

## Explicitly not approved

- Public token-minting or session-signing endpoints.
- Shared signing secrets in frontend bundles.
- Passwords or long-lived tokens in localStorage.
- Trusting a client-supplied user id, role, email or audience.
- Silent fail-open if Identity is unavailable.
- Public registration until abuse controls, verification, consent and recovery workflows are implemented.
- Claiming the service is live because a repository build or unit test passes.

## Current state

The Studio AI proxy is implemented and its CI regression suite passes, but its previous HMAC session verifier is not a complete identity system. It must not be used as a substitute for the Identity service described here. Studio remains fail-closed until the authoritative service and introspection integration are implemented and accepted.
