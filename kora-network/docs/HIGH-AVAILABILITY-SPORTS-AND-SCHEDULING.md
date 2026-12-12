# KORA GLOBAL — High Availability, Sports and Programming Standard

**Status:** Architecture baseline for implementation. This document does not claim that redundant servers, sports rights, live feeds, backups or service-level objectives are already operational.

## 1. Purpose

KORA GLOBAL is to be a premium African-first international television and sports platform operated on IZAKHONO infrastructure. The platform must remain recoverable when a host, application process, database node, storage component, network path or delivery provider fails.

The design target is resilient service with tested failover. Absolute zero downtime cannot be guaranteed; actual availability, recovery time and data-loss objectives must be measured and published only after acceptance.

## 2. Target production topology

```
Viewers / TV apps / mobile / web
             |
     Multi-provider DNS
             |
 IZAKHONO EDGE (redundant ingress)
             |
  Health-checked traffic routing
       /                 \
 App node A           App node B
       \                 /
       Shared stateless services
             |
  Connection pool / service mesh
             |
 PostgreSQL primary <-> standby
             |
   WAL archive / PITR backups

Media contribution A/B -> redundant ingest
             -> transcode/packaging workers
             -> replicated origin/object storage
             -> multi-edge CDN delivery
             -> adaptive HLS/DASH playback

All services -> IZAKHONO OBSERVE
All secrets -> IZAKHONO VAULT
All durable work -> IZAKHONO QUEUE
Backups -> IZAKHONO BACKUP + independent failure domain
```

### Application tier

- Minimum two independent runtime nodes in separate failure domains; add a third node for maintenance headroom when load and budget justify it.
- Stateless application processes; sessions and durable state live in shared services.
- Health-checked ingress removes unhealthy nodes and reintroduces them only after readiness checks pass.
- Rolling or blue/green deployment with connection draining, schema compatibility checks and automated rollback.
- No single host or ingress node is allowed to be the only route to the viewer app.

### Data tier

- PostgreSQL primary/standby with documented synchronous or asynchronous replication choice and measured trade-offs.
- Automated failover must fence the former primary to prevent split-brain.
- WAL archiving and point-in-time recovery; connection pooler must follow the elected primary.
- Database backups are not the same as object/media backups. Back up both independently.
- Regular failover and restore drills; record observed RPO and RTO.

### Media delivery tier

- Separate application hosting from media ingest, transcoding, packaging, origin storage and CDN delivery.
- Redundant contribution paths and origin paths for major live events where the rights holder supports them.
- Adaptive bitrate ladders and HLS/DASH packaging; low-latency mode only after player/device/network testing.
- Multi-CDN/provider adapter with health-based steering and tested fallback. Provider adapters remain replaceable.
- Measure egress, bitrate, concurrency, cache hit rate, startup time, rebuffering, transcoder queue depth and per-event cost.
- Live-stream redundancy must include source feed rights and technical redundancy; duplicating a broken or unauthorised feed is not resilience.

## 3. Backup and disaster recovery

Use an encrypted 3-2-1 strategy:

1. Production data on the primary service.
2. A separate replicated backup copy with separate credentials and failure domain.
3. An immutable or offline recovery copy, protected from production account compromise.

Requirements:
- Automated PostgreSQL base backups plus continuous WAL archive.
- Object/media versioning, checksums and lifecycle policy.
- Encrypt in transit and at rest; rotate keys and test key recovery.
- Separate backup credentials from application and database credentials.
- Alert on missed backups, unexpected backup size, integrity mismatch and retention failure.
- Daily automated integrity checks and scheduled restore drills.
- Quarterly full disaster-recovery exercise rebuilding from source, infrastructure definitions, secrets recovery process and backups.
- A backup is not accepted until restoration to an isolated environment is proven and the restored application passes data-integrity and playback checks.

Initial targets, subject to measurement:
- Transactional data RPO: 5 minutes or better.
- Core application/data RTO: 30 minutes or better.
- Live-event source failover: target seconds where dual contribution is available.
- Core app availability objective: 99.95% monthly after operational acceptance.
These are goals, not current achieved results or contractual guarantees.

## 4. Movie scheduling: two repeats per cycle

### Default rule

A programming cycle defaults to **30 calendar days**. The cycle duration and timezone must be configurable per channel and versioned, but cannot be changed retroactively to evade repeat counts.

For each canonical movie title and channel/territory schedule:
- One premiere is permitted.
- A maximum of two additional repeat broadcasts are permitted in that cycle.
- A third repeat is rejected by server-side policy and database transaction logic.
- Draft or cancelled schedule entries do not count as aired repeats.
- A published broadcast occurrence counts once when it actually starts/airs; rescheduling the same occurrence must not double-count it.
- Each occurrence has an immutable unique ID and idempotency key.
- Repeats are counted across schedule changes and operator accounts, not per editor.
- Trailers, promos and short clips are excluded only when they are not substantially a full movie broadcast.
- On-demand availability is governed by the content licence and is not silently treated as a linear repeat; if KORA promotes a full replay as a broadcast event, the same cycle policy applies.

### Required scheduler data

Each scheduled occurrence records:
- canonical content ID and title/version;
- channel, territory and timezone;
- cycle ID and policy version;
- occurrence ID and classification (premiere or repeat 1/2);
- planned start/end and actual start/end;
- rights window and permitted platforms;
- age rating, language and accessibility metadata;
- state (draft, approved, scheduled, aired, cancelled, failed);
- operator/approver and immutable audit event.

### Enforcement

- Validate before schedule approval and again immediately before playout.
- Use a transactional counter/ledger keyed by canonical content ID + channel + territory + cycle ID.
- Enforce a uniqueness/idempotency constraint for occurrence IDs.
- Fail closed if rights metadata or cycle classification is missing.
- Show the operator: premiere status, repeats used (0/2, 1/2, 2/2), remaining allowance and next eligible cycle.
- Overrides are disabled by default. Any future exception requires a named authorised approver, reason, rights check and immutable audit record. No override may silently bypass a legal rights restriction.

## 5. Major sports strategy — rights first

KORA's sports roadmap should pursue a broad portfolio, especially competitions important to African viewers. The list below is a **rights acquisition target list**, not a representation that KORA currently owns or can stream any event.

### Football
- AFCON and other CAF national-team competitions.
- CAF Champions League and CAF Confederation Cup.
- Major African domestic leagues and national-team qualifiers.
- English Premier League, UEFA Champions League/Europa competitions, La Liga, Serie A and Bundesliga.

### Rugby
- Rugby World Cup, United Rugby Championship, Rugby Championship, Six Nations, Currie Cup and major test matches.

### Cricket
- ICC events, Proteas home/away rights, SA20 and major franchise competitions.

### Other major sports
- Formula 1, MotoGP and major motorsport.
- NBA, Basketball Africa League and national-team competitions.
- Grand Slam tennis and major tours.
- Athletics, boxing, combat sports, golf, cycling and major African events.

### Rights control record

Every competition/event package must record:
- rights owner/licensor and authorised contracting entity;
- territory and language;
- linear, OTT, mobile, connected-TV and public-viewing rights separately;
- live, delayed, highlights, clips, catch-up, archive and replay permissions separately;
- exclusivity, blackout windows and sublicensing rights;
- start/end dates, event list and permitted platforms;
- technical delivery specifications and source-feed redundancy;
- commercial fee, minimum guarantee, revenue share and reporting terms;
- signed contract/evidence location, approval owner and renewal/expiry alerts.

No event is enabled for distribution until an authorised operator verifies the signed rights evidence, exact territory, platform, event and permitted use. If a territory or permission is unclear, block the stream. Never scrape, relay or repackage unauthorised streams.

## 6. Sports viewer experience

Build a dedicated Sports hub:
- Live now and upcoming schedule, localised to viewer timezone.
- Competition and team pages, fixtures, standings and results from licensed/verified data sources.
- Event reminders, catch-up and highlights only where rights permit.
- Adaptive bitrate player, captions/audio tracks, reconnect and fallback slate.
- Territory-aware entitlement, blackout and PPV/subscription checks.
- Event-specific concurrency forecast and live operations dashboard.
- Clearly identify whether an event is live, delayed, replay, highlights or unavailable in the viewer's territory.

## 7. Operations and release gates

Before production:
1. Inventory existing IZAKHONO compute, network, database, storage, DNS, backup and media services.
2. Produce a failure-mode matrix, dependency map, cost estimate and capacity model.
3. Deploy at least two application nodes and test node termination/maintenance while serving traffic.
4. Demonstrate database failover without split-brain and verify measured RPO/RTO.
5. Restore database and media assets from independent backups into an isolated environment.
6. Simulate origin, CDN, ingress and contribution failures.
7. Run load tests at planned concurrent viewer levels with headroom; measure cost per viewer-hour and event.
8. Add automated movie repeat policy tests for two allowed repeats, third-repeat rejection, cancellation, rescheduling, duplicate retries, cycle rollover, territory/channel separation and concurrent schedule edits.
9. Test rights enforcement for territory, platform, blackout, expiry and live/catch-up/highlights distinctions.
10. Run a private-beta sports event rehearsal before public launch.

## 8. Commercial and safety controls

- Do not buy servers, reserve capacity or enable recurring spend until exact resources, region/failure domain, price and billing term are verified and approved.
- Use autoscaling only with quotas, budget alerts and hard ceilings.
- No secrets in source control.
- Human approval is required for rights agreements, rights activation, event promotion, external partner communications, spend, payouts and public launch.
- Preserve existing payments, moderation, privacy, child-safety and legal controls.
- Do not advertise sports coverage, availability, capacity or uptime before signed rights and measured operational acceptance.
