import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvPostgresStore } from "./postgres-store.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";
const record = {
  tenantId, brandId: "iza-tv", assetId,
  sourceSha256: "a".repeat(64),
  masterPlaylistKey: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
  renditions: [{ name: "720p", playlistKey: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8` }],
  probe: { durationSeconds: 90, videoCodec: "h264" },
  processedAt: "2026-12-09T10:00:00.000Z",
  state: "processed-private", publishable: false
};

function fakePool({ rowCount = 1, failAt = null } = {}) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (failAt && sql.startsWith(failAt)) throw new Error("SIMULATED_DATABASE_FAILURE");
      if (sql.startsWith("UPDATE")) return {
        rowCount,
        rows: rowCount ? [{ id: assetId, tenant_id: tenantId, processing_state: "processed-private" }] : []
      };
      return { rowCount: 0, rows: [] };
    },
    release() { released = true; }
  };
  return { pool: { async connect() { return client; } }, calls, isReleased: () => released };
}

test("private asset persistence sets transaction-local tenant before tenant-scoped update", async () => {
  const fake = fakePool();
  const store = createIzaTvPostgresStore({ pool: fake.pool });
  const result = await store.recordProcessedAsset(record);
  assert.equal(result.processing_state, "processed-private");
  assert.deepEqual(fake.calls.map(x => x.sql.split(" ")[0]), ["BEGIN", "SELECT", "UPDATE", "COMMIT"]);
  assert.match(fake.calls[1].sql, /set_config\('app\.tenant_id', \$1, true\)/);
  assert.deepEqual(fake.calls[1].params, [tenantId]);
  assert.match(fake.calls[2].sql, /tenant_id = \$1::uuid/);
  assert.match(fake.calls[2].sql, /source_sha256 = \$7/);
  assert.equal(fake.isReleased(), true);
});

test("asset absent or source hash mismatch rolls back and never commits", async () => {
  const fake = fakePool({ rowCount: 0 });
  const store = createIzaTvPostgresStore({ pool: fake.pool });
  await assert.rejects(store.recordProcessedAsset(record), /ASSET_NOT_FOUND_OR_SOURCE_HASH_MISMATCH/);
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  assert.equal(fake.calls.some(x => x.sql === "COMMIT"), false);
  assert.equal(fake.isReleased(), true);
});

test("database failure rolls back and releases the connection", async () => {
  const fake = fakePool({ failAt: "UPDATE" });
  const store = createIzaTvPostgresStore({ pool: fake.pool });
  await assert.rejects(store.recordProcessedAsset(record), /SIMULATED_DATABASE_FAILURE/);
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  assert.equal(fake.isReleased(), true);
});

test("rejects non-UUID tenant scope before acquiring a connection", async () => {
  let connections = 0;
  const store = createIzaTvPostgresStore({ pool: { async connect() { connections += 1; } } });
  await assert.rejects(store.withTenant("tenant-a", async () => {}), /TENANT_UUID_REQUIRED/);
  assert.equal(connections, 0);
});

test("refuses records that could be published or belong to another brand", async () => {
  const fake = fakePool();
  const store = createIzaTvPostgresStore({ pool: fake.pool });
  await assert.rejects(store.recordProcessedAsset({ ...record, publishable: true }), /INVALID_IZA_TV_PRIVATE_ASSET_RECORD/);
  await assert.rejects(store.recordProcessedAsset({ ...record, brandId: "kora" }), /INVALID_IZA_TV_PRIVATE_ASSET_RECORD/);
  assert.equal(fake.calls.length, 0);
});
