# IZAKHONO QUEUE NODE

Owned jobs, retries and scheduling for IZAKHONO platforms.

## V1 capabilities

- named queues;
- scheduled `runAt` jobs;
- worker leases with expiry/recovery;
- retries;
- max-attempt dead-lettering;
- recurring interval jobs;
- unique-key idempotency;
- job cancellation;
- queue statistics;
- activity ledger;
- private service-key authentication;
- optional per-queue service keys, isolated from the global queue-administration key;
- SQLite WAL persistence;
- zero runtime npm dependencies.

## Use cases

- Growth OS reporting and account polling;
- approved social/ad publishing;
- webhook retries;
- email/notification jobs;
- backups;
- periodic data synchronization;
- platform maintenance tasks.

## Queue-scoped service credentials

Set `IZAKHONO_QUEUE_KEYS` to a JSON object mapping queue names to dedicated service keys (each at least 32 characters), for example:

```json
{"iza-tv-media":"a-dedicated-random-secret-of-at-least-32-characters"}
```

When a queue-scoped key is configured, enqueue, lease, acknowledge, fail, cancel, stats and dead-letter operations for that queue require its key. The global `IZAKHONO_QUEUE_KEY` cannot bypass a configured queue boundary. It remains the administrative credential for the global activity ledger and for queues that have not been individually scoped.

Keep each queue key in the owning service's secret manager. Never put keys in Git, job payloads, logs or browser code. Queue scoping is a service credential boundary; workers must still validate tenant identity, object prefixes and rights independently.

Workers pull jobs using a lease. If a worker dies, the lease expires and the job becomes available again.

This replaces the core scheduled-job/queue portion of hosted workflow services when installed on an IZAKHONO-controlled node.
