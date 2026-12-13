# EDU-BUILD 360 — isolated owned staging workload

**Workload ID:** `external-edu-build-ecd360`  
**Owner/consumer:** EDU-BUILD Institute – Shelton Campuses  
**Infrastructure authority:** IZAKHONO Infrastructure  
**Catalogue status:** not an IZAKHONO product; no entry is added to `owner-host/platforms.json`.

## Boundary

This is an owner-authorised shared-services workload, not a transfer of EDU-BUILD ownership or product identity. It receives an isolated Docker runtime and its own source checkout. It does not share another product's database, authentication, secrets, payment ledger or engine.

The deployment target is loopback-only staging at `127.0.0.1:18115`. It does not change DNS, public traffic, the existing EDU-BUILD website, live payment settings or student-data gates.

## Source access

The repository is private:

`https://github.com/bevanshelton-netizen/edubuild-ecd360.git`

The infrastructure environment may use an existing protected Git credential helper. Otherwise configure a fine-grained, read-only token scoped only to this repository in:

`/etc/izakhono/edubuild-ecd360.env`

Example variable name:

`EDUBUILD_GITHUB_TOKEN=...`

The file must be owned by root and have mode `0600`. The token is used only for Git fetch operations. It is never passed to Docker, Vite, the browser, logs or deployment receipts. Do not commit the token or paste it into ChatGPT.

## Release path

1. The infrastructure executor reads the fixed workload ID from the desired-state control file.
2. The allow-listed deployer fetches `release/edu-build-360-deployment`.
3. Docker builds the existing EDU-BUILD application and runs its complete verification chain.
4. A candidate container is checked on loopback.
5. Only after candidate health/readiness and the closed commercial gate pass is the loopback staging container replaced.
6. A root-only deployment receipt records the source commit and internal health evidence.

## Required gates

- `readyForPaidTraffic=false`
- live payments disabled
- real student/child data disabled
- no public DNS or traffic changes
- external resilience preserved
- no laptop runtime or deployment dependency

A healthy loopback staging container is not a public-live or production acceptance claim. Public release requires a separately approved route, restored/verified dedicated backend, authentication and admissions tests, privacy/security acceptance, backup/restore evidence and independent HTTPS verification.
