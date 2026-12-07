# IZAKHONO Sovereign Node — ISN-01 Activation

## Official naming

- **Platform:** IZAKHONO SOVEREIGN NODE
- **First node:** ISN-01
- **Future multi-node fabric:** IZAKHONO SOVEREIGN GRID
- **Management plane:** IZAKHONO OWNER CONSOLE

The existing internal term **owner-node** remains a compatibility/protocol role. It is not the product name.

## Architecture boundary

NODE01 is IZAKHONO software authority, not a machine, VM, laptop, or provider product. ISN-01 is the first logical runtime identity. Its execution substrate is a separately provisioned cloud VM, dedicated server, colocation host, or later IZAKHONO-owned facility.

The owner's personal computer is not a production prerequisite and must not be used as the ISN-01 production host. It may be used optionally as an authenticated administration client. Provider-supplied compute must not be described as IZAKHONO-owned physical hardware.

## What activation means

ISN-01 activation is deliberately fail-closed. The selected production runtime host must have the genuine bootstrap marker:

```
/var/lib/izakhono-cloud/READY
```

The activation command verifies:

1. the genuine host bootstrap marker exists;
2. the host's Docker engine responds;
3. the machine is recorded as **ISN-01** in a persistent sovereign-node identity receipt;
4. when a KORA handoff directory is supplied, the reviewed KORA owner-node proof runs and its cutover receipt is hashed into the ISN-01 identity.

A local development marker, CI proof, or laptop/desktop state cannot substitute for the production host marker.

## Cloud-host activation command

After the approved cloud compute resource has been provisioned, secured, bootstrapped from the pinned release, and the KORA handoff ZIP has been transferred to that host and extracted, run on the cloud host:

```bash
sudo python3 /opt/izakhono-cloud/activate-isn-01.py \
  --handoff /path/to/kora-owner-node-handoff
```

The exact installed script path must be confirmed against the pinned release on the host before execution. Do not assume a path or execute this command from the owner's personal computer.

Successful workload proof writes:

```
/var/lib/izakhono-cloud/SOVEREIGN-NODE.json
```

The expected safe state is:

- `node_name=ISN-01`
- `platform_name=IZAKHONO SOVEREIGN NODE`
- `workload_project=kora-network`
- `workload_proof=verified`
- `public_ready=false`
- `commercial_ready=false`

## What activation does not do

Activation does not create or pay for a cloud account, provision a provider resource, change DNS, enable public ingress, issue TLS certificates, enable payments, or claim commercial readiness. Provider account identity checks, billing acceptance, legal terms, and any chargeable resource approval remain explicit owner-only prerequisites.

## Next gate after ISN-01 workload proof

Only after the real cloud host produces a verified identity receipt should the platform proceed to the reversible public-ingress path and independent external HTTPS/DNS verification. The existing external fallback remains intact until those proofs pass.

## Required readiness separation

- Software validated: automated tests and CI pass.
- Cloud substrate provisioned: provider confirms the resource exists and is reachable.
- ISN-01 activated: the approved runtime host passes bootstrap and writes the sovereign-node identity receipt.
- Workload verified: application deployment, isolation, persistence and health checks pass.
- Public ready: reversible ingress is applied and independent external HTTPS/DNS checks pass.
- Commercial ready: product-specific security, data, backup/restore, payment, legal and operational gates pass.

CI `--ci-proof` is software evidence only. It is never a substitute for real-host, public-endpoint, or commercial proof.

Until all applicable real-world gates are evidenced, retain:

- `public_ready=false`
- `commercial_ready=false`
