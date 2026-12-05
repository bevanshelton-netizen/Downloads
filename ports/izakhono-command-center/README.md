# IZAKHONO Command Centre

This is the owner-facing portfolio control surface for the IZAKHONO operating portfolio.

## Data and behaviour

- `portfolio-status.json` is the dated evidence snapshot consumed by `index.html`.
- Statuses are based on inspected deployments, CI results and backend availability. A Vercel `READY` build is not proof that every customer workflow or payment is operational.
- The page is a static snapshot, not live telemetry. It does not itself deploy software or mutate connected platforms.
- "Save local edits" stores changes in the current browser only. Those edits are not written back to the portfolio source of truth.
- Independent organisations are excluded from this IZAKHONO view.

## Runtime and access

- NODE01 is the IZAKHONO software platform. A laptop, Linux host or container runtime is an optional execution environment, not NODE01 itself.
- The owner cutover uses `scripts/izakhono/portfolio-cutover.sh` and binds the service to `127.0.0.1:18103`.
- Keep the owner dashboard loopback-only. Do not expose this static operational snapshot directly to the public internet.
- Remote access, if required, must be added through an approved private access layer (VPN or Cloudflare Access) before any public route is enabled.

## Verification

- `node verify.mjs` validates the evidence snapshot, project statuses, the 54-business IZAKHONO catalogue and separation of independent Ubuntu ventures.
- `izakhono-command-center-ci.yml` checks inline JavaScript, builds the container and smoke-tests the served page and JSON.
- `izakhono-command-center-alpha.yml` prepares the container through the central IZAKHONO Alpha build workflow.
- Alpha build success is not a production deployment. The owner cutover remains pending an approved persistent runtime.
