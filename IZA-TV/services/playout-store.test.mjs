import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvPlayoutStore } from "./playout-store.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const channelId = "22222222-2222-4222-8222-222222222222";
const eventId = "33333333-3333-4333-8333-333333333333";

function fakePool({ insertRowCount = 1 } = {}) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith("INSERT INTO iza_tv.playout_events")) return {
        rowCount: insertRowCount,
        rows: insertRowCount ? [{ id: eventId, tenant_id: tenantId, channel_id: channelId, event_type: "started" }] : []
      };
      if (sql.startsWith("SELECT id, tenant_id, channel_id, event_type")) return {
        rowCount: 1, rows: [{ id: eventId, tenant_id: tenantId, channel_id: channelId, event_type: "started" }]
      };
      if (sql.startsWith("SELECT e.id AS schedule_entry_id")) return { rowCount: 1, rows: [{ schedule_entry_id: "schedule-row" }] };
      return { rowCount: 0, rows: [] };
    },
    release() { released = true; }
  };
  return { pool: { async connect() { return client; } }, calls, released: () => released };
}

test("schedule query uses tenant transaction and database-enforced rights, QC and editorial gates", async () => {
  const fake = fakePool();
  const store = createIzaTvPlayoutStore({ pool: fake.pool });
  const rows = await store.listRightsClearedSchedule({
    tenantId, channelId, territory: "ZA", deliveryMode: "linear",
    from: "2026-12-09T00:00:00Z", to: "2026-12-10T00:00:00Z"
  });
  assert.equal(rows.length, 1);
  assert.deepEqual(fake.calls.map(x => x.sql.split(" ")[0]), ["BEGIN", "SELECT", "SELECT", "COMMIT"]);
  assert.deepEqual(fake.calls[1].params, [tenantId]);
  assert.match(fake.calls[2].sql, /sv\.state = 'published'/);
  assert.match(fake.calls[2].sql, /a\.qc_status = 'passed'/);
  assert.match(fake.calls[2].sql, /g\.territories @> ARRAY\[\$3\]::text\[\]/);
  assert.equal(fake.released(), true);
});

test("as-run event insert is tenant scoped and idempotent", async () => {
  const fake = fakePool();
  const store = createIzaTvPlayoutStore({ pool: fake.pool });
  const event = await store.recordAsRunEvent({
    tenantId, id: eventId, channelId, eventType: "started",
    actualAt: "2026-12-09T10:00:00Z", details: { source: "scheduled" }
  });
  assert.equal(event.inserted, true);
  assert.match(fake.calls[2].sql, /ON CONFLICT \(tenant_id, id\) DO NOTHING/);
  assert.deepEqual(fake.calls[1].params, [tenantId]);
  assert.equal(fake.released(), true);
});

test("duplicate as-run event returns existing row without a second insert", async () => {
  const fake = fakePool({ insertRowCount: 0 });
  const store = createIzaTvPlayoutStore({ pool: fake.pool });
  const event = await store.recordAsRunEvent({ tenantId, id: eventId, channelId, eventType: "started" });
  assert.equal(event.inserted, false);
  assert.equal(fake.calls.filter(x => x.sql.startsWith("INSERT")).length, 1);
  assert.equal(fake.calls.filter(x => x.sql.startsWith("SELECT id, tenant_id")).length, 1);
});

test("playout store rejects invalid tenant, channel, dates and event types before database access", async () => {
  const fake = fakePool();
  const store = createIzaTvPlayoutStore({ pool: fake.pool });
  await assert.rejects(store.listRightsClearedSchedule({ tenantId: "tenant-a", channelId, territory: "ZA", deliveryMode: "linear", from: "2026-12-09", to: "2026-12-10" }), /INVALID_TENANT_ID_UUID/);
  await assert.rejects(store.listRightsClearedSchedule({ tenantId, channelId, territory: "ZA", deliveryMode: "linear", from: "2026-12-10", to: "2026-12-09" }), /PLAYOUT_WINDOW_INVALID/);
  await assert.rejects(store.recordAsRunEvent({ tenantId, channelId, eventType: "publish" }), /PLAYOUT_EVENT_TYPE_INVALID/);
  assert.equal(fake.calls.length, 0);
});
