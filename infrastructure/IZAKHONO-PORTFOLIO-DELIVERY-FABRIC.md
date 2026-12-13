# IZAKHONO Portfolio Delivery Fabric

**Status:** Portfolio-wide mandatory delivery standard  
**Authority:** IZAKHONO Infrastructure  
**Reference implementation:** KORA Network (already live and functional)  
**Primary execution:** IZAKHONO Infrastructure Executor  
**Production rule:** no customer-facing platform is routed through the owner's laptop.

## 1. Purpose

KORA is the proven operational reference, not a platform to rebuild. Every other authorised IZAKHONO product must use the same hardened delivery fabric while retaining its own application, data boundaries, runtime configuration, release approvals and independently deployable engine.

This is a shared delivery path, not a shared monolithic product runtime. One platform's outage, release, database or engine must not take down another platform.

## 2. Canonical path

`IZAKHONO CODE / approved source mirror
  -> source integrity + dependency checks
  -> product-specific tests and release gates
  -> immutable, versioned build artifact
  -> IZAKHONO Infrastructure Executor
  -> allow-listed product deployer
  -> isolated product runtime
  -> FORTRESS security and health checks
  -> IZAKHONO EDGE / DNS / TLS
  -> public HTTPS verification
  -> release receipt + monitoring + rollback`

GitHub Actions validates source and observes production. It is not the production scheduler and does not need a self-hosted runner to deploy. The infrastructure-resident executor reads `infrastructure/control/portfolio-desired-state.json`, resolves fixed IDs through `izakhono-infrastructure-executor/targets.json`, and executes only allow-listed scripts.

## 3. KORA preservation rule

KORA is already live and functional. Its production route is protected:
- do not rebuild, redeploy, migrate databases, change DNS, rotate production secrets or change payment/video providers merely to standardise other projects;
- treat KORA as the reference for release evidence, health checks, operational ownership and rollback discipline;
- any KORA change must be product-specific, tested, approved and independently reversible;
- the current live route remains authoritative until a separately verified replacement is deliberately approved.

The existence of an alternate KORA workflow or container definition is not permission to cut traffic over.

## 4. Portfolio onboarding contract

Every platform registered in `owner-host/platforms.json` must have:
1. one stable platform ID and one canonical source/repository;
2. a fixed Linux deployer in `izakhono-owned-cloud/`;
3. a matching target in `izakhono-infrastructure-executor/targets.json`;
4. its own isolated process/container, port, environment and secrets;
5. product-specific build, type, migration and security checks;
6. health and readiness probes that do not depend on the owner laptop;
7. backup/restore and rollback evidence appropriate to its data risk;
8. a public hostname and independently verified HTTPS route before a live claim;
9. a release receipt linking source commit, artifact digest, target, timestamp and verification results;
10. an external fallback only where required for continuity, never as the source of truth.

A platform may not be added to the production catalog until its deployer and target are present and the contract checks pass.

## 5. Mandatory release stages

**Stage A — Source:** pin the commit; check repository/source ownership; reject unreviewed secret material; record dependencies and lockfile.

**Stage B — Product quality:** run the platform's real tests, type checks, build, schema/migration checks, security checks, accessibility and mobile/public-experience checks. Missing scripts must be reported as a blocker, not silently skipped.

**Stage C — Artifact:** build once; identify the artifact by immutable digest; do not rebuild different bytes during promotion.

**Stage D — Infrastructure:** resolve the platform ID to an allow-listed deployer; verify host eligibility, capacity, secrets availability, storage, backups and network policy. No arbitrary shell command may be accepted from desired state.

**Stage E — Release:** deploy to isolated runtime; perform local health/readiness probes; retain the previous known-good artifact; promote only after canary success.

**Stage F — Edge:** verify origin health, DNS, TLS certificate, routing and public HTTPS from outside the host. Never point a live hostname at an unverified origin.

**Stage G — Product acceptance:** test real customer journeys, account access, content/media, payment handoff and reconciliation, email, privacy, legal disclosures and role boundaries as applicable.

**Stage H — Evidence:** write a release receipt and status label. Only evidence-backed public verification can qualify as live.

## 6. Fail-closed and rollback rules

- Any failed required stage blocks promotion.
- A failed canary leaves the current production version untouched.
- A failed post-promotion health check triggers rollback to the last known-good artifact.
- If the owned route is unavailable, use the approved external fallback where one exists; never fall back to the laptop.
- Database migrations must be backward-compatible or have an explicit tested restore plan. Do not assume application rollback reverses a database migration.
- No automatic DNS cutover, payment-provider change, data migration or destructive operation is inferred from a code merge.
- No production secrets are copied into Git, build logs, browser bundles or chat.
- No deployment may weaken privacy rules: no behavioural tracking, profiling, silent analytics or advertising identifiers.

## 7. Independence and ownership

The delivery fabric is shared; product engines are not. Each product keeps its own:
- application/runtime lifecycle;
- database schema and access policy;
- secrets and identity boundaries;
- customer, content and payment records;
- release approvals and rollback;
- legal, regulatory and safety gates.

Shared infrastructure services are consumed through explicit interfaces. No product is allowed to become a hidden runtime dependency of another product.

EDU-BUILD INSTITUTE – Shelton Campuses is a separate organisation and must remain outside the IZAKHONO product catalogue. Where an owner-approved shared-services request exists, it may run as a dedicated `run-workload` target only. That workload must have an isolated runtime, source, secrets, identity, data boundary, health checks and rollback; it must not be represented as an IZAKHONO product or depend on another product engine. This does not authorise public DNS changes, customer-traffic cutover, live payments or real student-data onboarding.

## 8. Status vocabulary

- **BUILT / VERIFIED:** source and product checks passed.
- **DEPLOYED / INTERNAL VERIFIED:** target runtime is healthy; public reachability not yet established.
- **EXTERNAL LIVE VERIFIED:** the named external production URL passed current public HTTPS and product checks.
- **OWNED LIVE VERIFIED:** owned runtime, FORTRESS, EDGE, DNS/TLS, backup/restore, public HTTPS and product acceptance all passed.
- **BLOCKED:** one or more required gates failed or evidence is absent.

Do not report a platform as live because a workflow is green, an image exists, a container starts, or a deployment API says READY.

## 9. Rollout order

1. Protect KORA's current live production route; use it as the reference, without changing it.
2. Validate the existing executor, platform catalogue and target registry as one consistent contract.
3. Bring FAISReady and Allegro Vibez through their existing product-specific deployers and release gates.
4. Bring FORTRESS and IZAKHONO ONE through their own engines and security gates.
5. Continue through every other authorised IZAKHONO platform in the catalogue.
6. Prioritise revenue continuity: retain working payment links, domains, email and public customer journeys until replacements are proven.
7. Record blockers and evidence per platform; do not mark the entire portfolio live based on one successful deployment.

## 10. Definition of done

The fabric is strengthened when every catalogued platform has a valid source, deployer, target, product gate, isolated runtime, health/readiness checks, rollback, and evidence receipt; the laptop can be switched off without affecting production; and KORA continues serving customers unchanged.
