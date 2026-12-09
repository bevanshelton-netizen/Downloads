import test from "node:test";
import assert from "node:assert/strict";
import { createLinearPlayoutTick, stableEventUuid } from "./linear-playout.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const channelId = "22222222-2222-4222-8222-222222222222";
const scheduleVersionId = "33333333-3333-4333-8333-333333333333";
const entryId = "44444444-4444-4444-8444-444444444444";
const assetId = "55555555-5555-4555-8555-555555555555";
const fallbackId = "66666666-6666-4666-8666-666666666666";
const entry = {
  tenant_id: tenantId, schedule_version_id: scheduleVersionId, schedule_entry_id: entryId,
  media_asset_id: assetId, master_playlist_key: "tenant/" + tenantId + "/assets/" + assetId + "/hls/master.m3u8",
  starts_at: "2026-12-09T10:00:00Z", ends_at: "2026-12-09T11:00:00Z"
};

function setup({ entries = [entry], rights = true, fallback = null, outputState = "started" } = {}) {
  const calls = [];
  const store = {
    async listRightsClearedSchedule(args) { calls.push(["schedule", args]); return entries; },
    async recordAsRunEvent(event) { calls.push(["asrun", event]); return { inserted: true }; }
  };
  const output = {
    async transition(input) { calls.push(["output", input]); return { state: outputState, metadata: { engine: "adapter" } }; }
  };
  const rightsCheck = async ({ assetId }) => typeof rights === "function" ? rights(assetId) : rights;
  const continuityProvider = async () => fallback;
  return { calls, tick: createLinearPlayoutTick({ store, output, rightsCheck, continuityProvider }) };
}

test("scheduled transition rechecks rights, invokes output and records as-run event", async () => {
  const { calls, tick } = setup();
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.state, "started");
  assert.equal(result.mode, "scheduled");
  assert.equal(calls[1][0], "output");
  assert.equal(calls[2][0], "asrun");
  assert.equal(calls[2][1].eventType, "started");
  assert.equal(calls[1][1].masterPlaylistKey, entry.master_playlist_key);
});

test("scheduled rights recheck failure uses only a separately rights-cleared tenant continuity asset", async () => {
  const fallback = {
    tenantId, assetId: fallbackId,
    masterPlaylistKey: "tenant/" + tenantId + "/assets/" + fallbackId + "/hls/master.m3u8",
    continuitySessionId: "77777777-7777-4777-8777-777777777777"
  };
  const { calls, tick } = setup({ rights: checkedAssetId => checkedAssetId === fallbackId, fallback });
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.mode, "continuity");
  assert.equal(calls[1][0], "output");
  assert.equal(calls[1][1].assetId, fallbackId);
  assert.equal(calls[2][1].eventType, "fallback");
});

test("no rights-cleared continuity asset blocks output", async () => {
  const { calls, tick } = setup({ entries: [], fallback: null });
  const result = await tick({ tenantId, channelId, territory: "ZA" });
  assert.equal(result.state, "blocked");
  assert.equal(calls.some(x => x[0] === "output"), false);
  assert.equal(calls.some(x => x[0] === "asrun"), false);
});

test("output must confirm transition before as-run event is recorded", async () => {
  const { calls, tick } = setup({ outputState: "pending" });
  await assert.rejects(tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" }), /PLAYOUT_OUTPUT_TRANSITION_NOT_CONFIRMED/);
  assert.equal(calls.some(x => x[0] === "asrun"), false);
});

test("transition event UUID is deterministic and valid", () => {
  const key = tenantId + ":" + channelId + ":" + scheduleVersionId + ":" + entryId;
  const id = stableEventUuid(key);
  assert.equal(id, stableEventUuid(key));
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("playout tick rejects cross-tenant schedule rows and invalid scope", async () => {
  const other = { ...entry, tenant_id: "77777777-7777-4777-8777-777777777777" };
  const { tick } = setup({ entries: [other] });
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.state, "blocked");
  await assert.rejects(tick({ tenantId: "tenant-a", channelId, territory: "ZA" }), /LINEAR_PLAYOUT_UUID_SCOPE_REQUIRED/);
});


test("rejects a cross-tenant row anywhere in the returned schedule, including future entries", async () => {
  const futureOtherTenant = {
    ...entry,
    schedule_entry_id: "88888888-8888-4888-8888-888888888888",
    starts_at: "2026-12-10T10:00:00Z",
    ends_at: "2026-12-10T11:00:00Z",
    tenant_id: "77777777-7777-4777-8777-777777777777"
  };
  const { calls, tick } = setup({ entries: [entry, futureOtherTenant] });
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.state, "blocked");
  assert.equal(calls.some(x => x[0] === "output"), false);
});

test("blocks overlapping published schedule rows instead of choosing one arbitrarily", async () => {
  const overlap = {
    ...entry,
    schedule_entry_id: "88888888-8888-4888-8888-888888888888",
    starts_at: "2026-12-09T10:30:00Z",
    ends_at: "2026-12-09T11:30:00Z"
  };
  const { calls, tick } = setup({ entries: [entry, overlap] });
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.state, "blocked");
  assert.match(result.reason, /overlapping or unordered/);
  assert.equal(calls.some(x => x[0] === "output"), false);
});

test("blocks a schedule row whose playlist key escapes its tenant asset namespace", async () => {
  const poisoned = { ...entry, master_playlist_key: "tenant/other/assets/master.m3u8" };
  const { calls, tick } = setup({ entries: [poisoned] });
  const result = await tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" });
  assert.equal(result.state, "blocked");
  assert.equal(calls.some(x => x[0] === "output"), false);
});

test("rejects malformed output metadata and does not write an as-run event", async () => {
  const calls = [];
  const store = {
    async listRightsClearedSchedule() { return [entry]; },
    async recordAsRunEvent(event) { calls.push(["asrun", event]); return { inserted: true }; }
  };
  const output = { async transition() { return { state: "started", metadata: [] }; } };
  const tick = createLinearPlayoutTick({
    store, output, rightsCheck: async () => true, continuityProvider: async () => null
  });
  await assert.rejects(
    tick({ tenantId, channelId, territory: "ZA", at: "2026-12-09T10:15:00Z" }),
    /PLAYOUT_OUTPUT_TRANSITION_NOT_CONFIRMED/
  );
  assert.equal(calls.some(x => x[0] === "asrun"), false);
});
