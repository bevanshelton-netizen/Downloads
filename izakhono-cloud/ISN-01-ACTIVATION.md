# IZAKHONO Sovereign Node — ISN-01 Activation

## Official naming

- **Platform:** IZAKHONO SOVEREIGN NODE
- **First logical runtime identity:** ISN-01
- **Future multi-node fabric:** IZAKHONO SOVEREIGN GRID
- **Software authority / control plane:** NODE01
- **Management plane:** IZAKHONO OWNER CONSOLE

NODE01 is software authority. It is not a physical machine, laptop, VM or cloud-provider product. ISN-01 is a logical runtime identity assigned to a separately provisioned execution host.

## Production activation target

The production activation target is an approved Ubuntu 24.04 cloud VM, dedicated server, colocation host or later IZAKHONO-owned facility. The owner's personal computer is not required to host, activate, or keep production online. It may be used only as an optional authenticated administration client.

The provider's compute resource is an execution substrate. It is not NODE01 and must not be described as IZAKHONO-owned physical hardware.

## What activation proves

Activation is fail-closed. On the selected runtime host, the immutable first-server bootstrap must first complete and create:

```
/var/lib/izakhono-cloud/READY
```

Then the activation command checks the genuine READY marker, verifies that the Docker server responds, and writes the persistent identity receipt:

```
/var/lib/izakhono-cloud/SOVEREIGN-NODE.json
```

After the reviewed KORA owner-node handoff has been extracted on that same runtime host, run:

```bash
sudo python3 izakhono-cloud/activate-isn-01.py \
  --handoff /path/to/kora-owner-node-handoff
```

A successful receipt must record:

- `node_name=ISN-01`
- `platform_name=IZAKHONO SOVEREIGN NODE`
- `workload_project=kora-network`
- `workload_proof=verified`
- `public_ready=false`
- `commercial_ready=false`

The handoff is not a public deployment. CI `--ci-proof` is software-path evidence only and must never be presented as a real runtime-host activation.

## First-server bootstrap

Use the owned-first infrastructure decision record before selecting compute. If no verified IZAKHONO-controlled runtime host exists, the documented OCI Always Free route is an optional, replaceable candidate—not a pre-approved resource and not a promise of capacity or zero charges.

The current bootstrap references are:

- `FIRST-SERVER-QUICKSTART.md`
- `ORACLE-ALWAYS-FREE-FIRST-SERVER.md`
- `install-first-server.sh`
- `check-first-server.sh`

The installer pins an immutable release payload, verifies its SHA-256, installs the stack and runs production proof. A real host must show `proof=pass` and have `/var/lib/izakhono-cloud/READY`. A `FAILED` marker or missing `READY` marker blocks activation.

## Optional local administration proof

The repository retains a Windows/WSL local-owner proof path for development and administration compatibility. Its `LOCAL_READY` marker is local-only and cannot activate production ISN-01, prove cloud hosting, or set public/commercial readiness. It is not a requirement for the production deployment and does not make the owner's computer part of the production architecture.

## Gates after workload activation

Keep these gates separate and evidence-driven:

1. **Software validated:** reproducible build and CI checks pass.
2. **Runtime substrate provisioned:** provider or owner control plane confirms the actual host/resource exists and is reachable.
3. **ISN-01 activated:** the real host has READY and a valid sovereign-node identity receipt.
4. **Workload verified:** KORA and each application pass health, isolation, persistence and restart tests.
5. **Recovery verified:** backup integrity and a real restore exercise pass; rollback is tested.
6. **Public ready:** reversible public ingress is configured; authoritative DNS and TLS are independently verified from outside the host.
7. **Commercial ready:** product-specific security, privacy, legal, support, payment and operational gates pass.

Activation does not change DNS, enable public ingress, issue TLS certificates, enable payments, or claim commercial readiness.

## Owner-only boundary

Provider account creation, identity verification, legal acceptance, payment-card verification and any chargeable resource approval remain owner-only actions where required. Never fabricate identity, accept provider terms, or create paid resources without explicit approval. Check IZAKHONO-controlled infrastructure first; keep any external compute reversible and cost-bounded.

Until every applicable gate is evidenced, retain:

- `public_ready=false`
- `commercial_ready=false`

Never describe NODE01 as a machine. Never treat an offline personal laptop as an infrastructure outage.
