# Portfolio onboarding gates: Allegro Vibez and FORTRESS

Date: 2026-12-10
Authority: IZAKHONO_INFRASTRUCTURE
Status: engineering assessment only; no production deployment authorised by this document.

## Shared delivery-fabric rule

Both products must use the IZAKHONO Portfolio Delivery Fabric. Each retains its own source, engine, database, secrets, runtime, release receipt, health checks, rollback and customer-facing release decision. KORA remains live and is not a migration target.

## ALLEGRO VIBEZ

### Existing assets verified
- Repository: `bevanshelton-netizen/allegro-vibez`, default branch `main`.
- Portfolio catalog ID: `allegro-vibez`.
- Executor target: `allegro-vibez`.
- Fixed deployer: `izakhono-owned-cloud/deploy-allegro-vibez.sh`.
- The deployer builds a versioned container, performs private canary health/route checks, then starts a loopback-only private pilot.
- It records that public DNS, public traffic and live payments were not changed, and sets `public_live_claim=false`.

### Blocking gates before any run
1. The protected infrastructure environment file must exist and be validated on the owned runtime; do not expose or copy secrets into GitHub or chat.
2. Verify the required IZAKHONO Core health endpoint and project-scoped public key configuration.
3. Review the deployer's production replacement sequence. It removes the current app container before starting the new one; rollback is image-based but there is a potential interruption window. Prefer a parallel-slot/switch-over design with health validation before retiring the prior instance.
4. Prove backup/restore and persistent data handling for every stateful dependency.
5. Validate the actual configured hostname, EDGE routing, TLS, external resilience and public HTTPS without changing customer traffic until an explicit release gate passes.
6. Verify payment handoff end-to-end using the approved iKhokha-only policy; no payment configuration changes during infrastructure onboarding.
7. Issue a release receipt with source commit, image digest, test results, health evidence, rollback target and public-live status.

Current classification: catalogued and deployer-present; **not confirmed deployed or publicly live by this assessment**.

## FORTRESS

### Existing assets verified
- Repository: `bevanshelton-netizen/SHELTON-FORTRESS`, default branch `main`.
- Repository manifest identifies `apps/api` as build context, `apps/api/Dockerfile`, port 8000 and `/health` health path.
- README explicitly describes FORTRESS as Alpha and says it is not approved for commercial production use.
- Remaining release gates documented by the product include genuine authorised endpoint telemetry, reboot/update/rollback proof, 72-hour stability, production TLS, backup/restore proof, external security review, code signing, legal/privacy approval and controlled customer acceptance.
- Attack-validation functionality is explicitly plan-only; no active adversary-emulation actions against production environments.

### Blocking gates before catalog registration or deployment
1. Define a production-grade deployment contract and dedicated fixed allow-listed deployer; repository currently has no verified IZAKHONO-owned production deployer in the executor target registry.
2. Replace development-only compose credentials and defaults with managed per-environment secrets; prove no development secrets or unsafe ports are exposed.
3. Establish isolated production data stores, migrations, backup/restore, tenant isolation, audit retention and incident response.
4. Validate API, Windows agent, Connect service, TURN/network exposure and each service's health/readiness model independently.
5. Complete the product's own Alpha exit gates, external security review, code signing and legal/privacy approval.
6. Keep attack validation plan-only until isolated lab execution, scope enforcement and cleanup are independently tested.
7. Only then add a catalog entry and matching executor target, run the CI contract, and deploy to a private canary before any public route.

Current classification: independent source repository exists; **not yet eligible for portfolio production deployment**.

## Execution policy
- Do not activate either product by adding or enabling a desired-state request until its blocking gates are evidenced.
- Do not alter KORA, shared DNS, payment routing or existing customer traffic as part of onboarding.
- No laptop production runtime or laptop deployment target.
- No external paid infrastructure or provider purchases without explicit approval.
- Status terms must distinguish `catalogued`, `build-verified`, `private-canary-verified`, `production-deployed` and `public-HTTPS-verified`.
