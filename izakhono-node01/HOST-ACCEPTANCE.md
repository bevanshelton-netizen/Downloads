# NODE01 Owned-Host Acceptance Standard

**Status:** Draft — planning and inspection only  
**Authority:** IZAKHONO  
**Logical software identity:** NODE01  
**Execution host:** Separate, replaceable physical or virtual environment  
**Spending authority:** None granted by this document

## 1. Non-negotiable operating rules

- Inspect IZAKHONO-owned equipment before considering external infrastructure.
- NODE01 is software; never identify it by a machine hostname, serial number, IP address, machine ID, or cloud instance ID.
- Record the execution host separately as `runtime_host`. Keep it UNBOUND until its identity and suitability are verified.
- The owner laptop is an administration client only. It is not an approved production host.
- Do not purchase, rent, provision, install, repartition, reimage, expose, or otherwise modify a host under this standard without explicit owner approval.
- Do not change public DNS, existing deployments, production data, or network firewall rules during inspection.
- No service is production-ready until the acceptance evidence is recorded and independently checked.

## 2. Candidate host inventory

For each candidate, record:

| Field | Required evidence |
|---|---|
| Ownership and availability | IZAKHONO ownership or documented authority to use; physical location and custodian |
| Manufacturer and model | Chassis/server label and system-reported model |
| CPU | Model, physical cores, threads, virtualization support |
| Memory | Installed RAM, usable RAM, ECC capability if present |
| Storage | Device model, type, capacity, health, SMART/NVMe status, available capacity |
| Network | Ethernet interface, link speed, static/reserved addressing plan, router/firewall owner |
| Power | PSU condition, UPS model/capacity, graceful-shutdown capability |
| Platform | OS/version, firmware/BIOS version, secure boot and disk-encryption status |
| Physical condition | Cooling, dust, fans, drive bays, cabling and environmental conditions |
| Recovery | Restore media, backup destination, recovery credentials held by owner |

Do not record passwords, API keys, private keys, recovery codes, or other secrets in this inventory.

## 3. Provisional sizing guidance

These are planning thresholds, not a purchase authorisation or a guarantee of capacity.

- **Small internal pilot:** 4+ modern CPU cores, 16 GB RAM, SSD storage, reliable wired networking.
- **Preferred first production host:** 8+ modern CPU cores, 32 GB RAM, 1 TB or larger enterprise-grade NVMe/SSD storage, wired networking and UPS.
- **Growth / multi-service host:** size only after measuring concurrent workloads, database size, object storage, build demand, AI/GPU requirements and recovery objectives.

ECC memory, mirrored storage, redundant power and a separate backup destination are preferred where supported. A single machine is not high availability; a UPS is not a backup.

## 4. Read-only inspection gate

Inspection must not change the machine. Collect:

1. Hardware inventory and OS identity.
2. CPU, memory and storage health.
3. Network interfaces and route information (do not publish private addresses).
4. Power, thermal and hardware-health indicators.
5. Existing workloads, services, containers and ports.
6. Current security posture: patch level, firewall state, encryption, remote access and administrator accounts.
7. Existing backup status and a proposed restore test.
8. Available capacity after accounting for existing workloads.

Stop and report any failing disk, overheating, unstable power, unsupported OS, unknown ownership, unapproved remote access, or insufficient capacity. Do not repair or upgrade as part of inspection.

## 5. Production acceptance gates

All gates must pass before NODE01 is bound to a host or used for production:

- **Ownership:** host use is authorised by IZAKHONO.
- **Isolation:** administrative access is restricted; public ingress is denied by default.
- **Identity:** NODE01 logical identity remains stable; runtime host binding is separately recorded.
- **Security:** supported OS, security updates, least privilege, firewall policy, encrypted secrets and auditable access.
- **Data:** data ownership, retention, encryption and restore procedures are documented.
- **Backup:** separate backup target exists; backup integrity and a restore test are evidenced.
- **Resilience:** UPS/graceful shutdown and recovery behaviour are tested; single-host limitations are explicitly accepted.
- **Observability:** health, storage, memory, CPU, temperature and security events are monitored without silent tracking or profiling.
- **Release:** install, health, service, rollback and independent verification evidence are recorded.
- **Owner approval:** explicit approval is recorded for installation, configuration changes and any expenditure.

## 6. Required acceptance record

A signed record must include:

- Candidate host asset reference and evidence date.
- Inspection operator and owner/custodian.
- Hardware and OS findings.
- Pass/fail result for every gate.
- Known risks and single points of failure.
- Proposed `runtime_host` binding (or UNBOUND).
- Backup and restore evidence references.
- Exact changes proposed, rollback plan and any costs.
- Owner approval reference.

## 7. Current known baseline

At the time this draft was prepared, the known owner laptop is reserved for administration only. No separate production host has been verified in the current inventory. No production host binding, purchase, paid hosting, DNS change, or installation is authorised by this document.

**Acceptance outcome:** NOT ACCEPTED until a candidate host is inspected and every required gate is evidenced.
