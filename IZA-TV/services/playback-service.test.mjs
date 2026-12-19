import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvPlaybackService } from "./playback-service.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const assetId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const catalogueId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const now = new Date("2026-12-10T04:00:00.000Z");
const manifestKey = `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`;
const authContext = { authenticated: true, brandId: "iza-tv", tenantId };
const row = {
  catalogue_item_id: catalogueId, catalogue_tenant_id: tenantId,
  media_asset_id: assetId, publication_status: "published",
  asset_id: assetId, asset_tenant_id: tenantId, title: "Test title",
  processing_state: "processed-private", qc_status: "passed",
  editorial_status: "approved", master_playlist_key: manifestKey,
  rights_grant_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  rights_status: "cleared", territories: ["ZA"], delivery_modes: ["ott"],
  starts_at: "2026-01-01T00:00:00.000Z", ends_at: "2027-01-01T00:00:00.000Z"
};
const probe = {
  status: "healthy", tenantId, assetId, manifestKey,
  manifestSha256: "a".repeat(64), segmentCount: 8,
  checkedAt: now.toISOString()
};

function fixture(overrides = {}) {
  const calls = { query: 0, inspect: 0, sign: 0, tenant: 0 };
  const store = {
    async withTenant(id, operation) {
      calls.tenant += 1;
      assert.equal(id, tenantId);
      return operation({
        async query(sql, params) {
          calls.query += 1;
          assert.match(sql, /LEFT JOIN iza_tv\.rights_grants/);
          assert.deepEqual(params, [tenantId, "test-title"]);
          return { rows: [calls.query > 1 ? (overrides.afterProbeRow ?? overrides.row ?? row) : (overrides.row ?? row)] };
        }
      });
    }
  };
  const service = createIzaTvPlaybackService({
    store,
    tenantId,
    inspectHlsOutput: async input => {
      calls.inspect += 1;
      assert.equal(input.tenantId, tenantId);
      assert.equal(input.assetId, assetId);
      assert.equal(input.manifestKey, manifestKey);
      return overrides.probe ?? probe;
    },
    signPlaybackUrl: async input => {
      calls.sign += 1;
      assert.equal(input.tenantId, tenantId);
      assert.equal(input.assetId, assetId);
      return {
        url: "https://media.example.test/signed/master.m3u8?token=opaque",
        expiresAt: new Date(now.getTime() + 300_000).toISOString()
      };
    }
  });
  return { service, calls };
}

const request = {
  authContext, slug: "test-title", territory: "ZA", deliveryMode: "ott", now
};

test("loads tenant-bound title and rights, independently probes output, then signs", async () => {
  const { service, calls } = fixture();
  const result = await service.authorize(request);
  assert.equal(result.allowed, true);
  assert.equal(result.url.startsWith("https://"), true);
  assert.deepEqual(calls, { query: 2, inspect: 1, sign: 1, tenant: 2 });
});

test("rejects cross-tenant authentication before opening a database transaction", async () => {
  const { service, calls } = fixture();
  await assert.rejects(
    () => service.authorize({ ...request, authContext: { ...authContext, tenantId: "22222222-2222-4222-8222-222222222222" } }),
    /IZA_TV_PLAYBACK_AUTH_TENANT_MISMATCH/
  );
  assert.deepEqual(calls, { query: 0, inspect: 0, sign: 0, tenant: 0 });
});

test("never signs when independent output inspection is unhealthy or stale", async () => {
  const { service, calls } = fixture({ probe: { ...probe, status: "unavailable" } });
  await assert.rejects(() => service.authorize(request), /PLAYBACK_OUTPUT_EVIDENCE_INVALID/);
  assert.equal(calls.sign, 0);
});

test("never signs when database rows do not exist", async () => {
  const { service, calls } = fixture();
  const noRowsStore = { async withTenant(id, operation) {
    return operation({ async query() { return { rows: [] }; } });
  }};
  const noRowsService = createIzaTvPlaybackService({
    store: noRowsStore, tenantId,
    inspectHlsOutput: async () => { calls.inspect += 1; return probe; },
    signPlaybackUrl: async () => { calls.sign += 1; return {}; }
  });
  await assert.rejects(() => noRowsService.authorize(request), /IZA_TV_PLAYBACK_TITLE_NOT_FOUND/);
  assert.equal(calls.inspect, 0);
  assert.equal(calls.sign, 0);
});

test("rejects malformed scope before querying", async () => {
  const { service, calls } = fixture();
  await assert.rejects(() => service.authorize({ ...request, slug: "../test-title" }), /IZA_TV_PLAYBACK_SLUG_INVALID/);
  await assert.rejects(() => service.authorize({ ...request, territory: "ZA;DROP" }), /IZA_TV_PLAYBACK_RIGHTS_SCOPE_INVALID/);
  assert.equal(calls.query, 0);
});

test("does not probe or sign an unpublished title", async () => {
  const { service, calls } = fixture({ row: { ...row, publication_status: "draft" } });
  await assert.rejects(() => service.authorize(request), /PLAYBACK_CATALOGUE_NOT_PUBLISHED/);
  assert.equal(calls.inspect, 0);
  assert.equal(calls.sign, 0);
});

test("does not probe or sign when the database has no current rights grant", async () => {
  const { service, calls } = fixture({ row: { ...row, rights_status: "revoked" } });
  await assert.rejects(() => service.authorize(request), /PLAYBACK_RIGHTS_NOT_CLEARED/);
  assert.equal(calls.inspect, 0);
  assert.equal(calls.sign, 0);
});

test("rechecks rights after probing and blocks a grant revoked during inspection", async () => {
  const { service, calls } = fixture({
    afterProbeRow: { ...row, rights_status: "revoked" }
  });
  await assert.rejects(() => service.authorize(request), /PLAYBACK_RIGHTS_NOT_CLEARED/);
  assert.equal(calls.query, 2);
  assert.equal(calls.inspect, 1);
  assert.equal(calls.sign, 0);
});
