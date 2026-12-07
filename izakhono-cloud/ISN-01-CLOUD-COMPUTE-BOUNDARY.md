# ISN-01 Cloud Compute Boundary

## Non-negotiable architecture rule

**NODE01 is IZAKHONO software authority. NODE01 is not a computer, server chassis, laptop, VM, or cloud-provider product.**

NODE01 is the control-plane identity and authority implemented by IZAKHONO software. It must not be represented as a physical device.

## Compute is an execution substrate

IZAKHONO workloads require compute to execute. That compute may be supplied by an approved cloud VM, dedicated server, colocation provider, or a later IZAKHONO-owned facility. The compute substrate is replaceable; NODE01 software authority, deployment policy, project data ownership, security controls, and receipts remain under IZAKHONO control.

The initial first-server path in `ORACLE-ALWAYS-FREE-FIRST-SERVER.md` is an optional cloud-compute bootstrap route. It provisions an Ubuntu 24.04 cloud VM in the selected OCI region when account capacity and eligibility permit. It does not require the owner's personal computer to host, operate, or remain online.

Provider ownership must be stated accurately:
- IZAKHONO owns and governs its software, configurations, application data, domain portfolio, deployment policies, and operating processes.
- The cloud provider supplies the underlying compute, network, and storage substrate under its service terms.
- A provider VM is not IZAKHONO-owned physical hardware.
- Do not describe provider-supplied infrastructure as wholly IZAKHONO-owned hardware.

## Naming and responsibilities

| Layer | Responsibility |
|---|---|
| NODE01 | IZAKHONO software authority and control-plane identity |
| IZAKHONO OWNER CONSOLE | Operator interface and approved control actions |
| IZAKHONO CODE / FORGE | Source, build definitions and release provenance |
| BUILDER | Reproducible application build and verification |
| PROVISIONER | Approved deployment and lifecycle orchestration |
| ISN-01 | First logical sovereign runtime node identity |
| Compute substrate | Replaceable cloud or dedicated execution capacity |
| FORTRESS | Security policy, isolation, monitoring and protection |
| EDGE / TLS / DNS | Public ingress, certificates and authoritative routing |

NODE02–NODE04 remain reserved logical roles for recovery, redundancy and scaling. They are not assumed to exist until separately provisioned and verified.

## Activation and readiness gates

The existing `/var/lib/izakhono-cloud/READY` marker remains a host-bootstrap proof on the selected cloud execution host. It is not a NODE01 identity marker and does not mean that a personal computer is required.

Keep these states distinct:
1. **Software validated:** automated tests and CI pass.
2. **Cloud substrate provisioned:** provider confirms the VM/resource exists and is reachable.
3. **ISN-01 activated:** the approved runtime host passes bootstrap and writes the sovereign-node identity receipt.
4. **Workload verified:** application deployment, isolation, persistence and health checks pass.
5. **Public ready:** reversible ingress is applied and independent external HTTPS/DNS checks pass.
6. **Commercial ready:** product-specific security, data, backup/restore, payment, legal and operational gates pass.

A CI `--ci-proof` is software evidence only. It must never be substituted for cloud-resource, real-runtime, public-endpoint or commercial proof.

## No-personal-computer rule

No deployment workflow may require the owner's laptop or desktop to be continuously online, serve as production compute, or act as the NODE01 authority. A personal device may be used optionally as an administrative client, but it is not a production dependency.

The platform must be manageable through authenticated cloud control-plane APIs and the IZAKHONO OWNER CONSOLE. Where provider account creation, identity verification, billing acceptance, or a one-time resource approval is legally required from the account holder, mark that as an owner-only external prerequisite. Never fabricate identity, payment, or provider acceptance.

## Cost and provider policy

Use verified IZAKHONO-controlled resources first. If no suitable owned execution substrate is provisioned, select a reversible external compute substrate with explicit cost limits and owner approval for any chargeable resource. The documented OCI Always Free option is a candidate only; verify current account eligibility, region capacity, network charges, storage limits and provider terms before relying on it.

Do not create paid resources, accept provider terms, or commit the owner to recurring charges without explicit approval. Keep deployment artifacts portable and retain the ability to migrate workloads to another approved substrate.

## Release rule

Until the real cloud substrate and all subsequent gates are evidenced, retain:
- `public_ready=false`
- `commercial_ready=false`

Never describe NODE01 as a machine. Never treat an offline personal laptop as an infrastructure outage. Never claim an external provider's hardware is IZAKHONO-owned physical infrastructure.
