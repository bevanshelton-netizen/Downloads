import test from "node:test";
import assert from "node:assert/strict";
import { preflightNext } from "./playout.mjs";

const tenantId = "tenant-iza-tv";
const startsAt = "2026-12-09T00:00:00Z";
const endsAt = "2026-12-09T01:00:00Z";
const approved = (id) => ({ id, tenantId, qcStatus: "passed", editorialStatus: "approved" });
const grant = (assetId) => [{
  tenantId, assetId, status: "cleared", territories: ["ZA"], deliveryModes: ["linear"],
  startsAt: "2026-01-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z"
}];

function input(overrides = {}) {
  return {
    tenantId, channelId: "channel-1", scheduleVersionId: "schedule-v1",
    entries: [{ id: "entry-1", assetId: "programme-1", startsAt, endsAt }],
    after: "2026-12-09T00:10:00Z",
    assetsById: { "programme-1": approved("programme-1"), "continuity-1": approved("continuity-1") },
    grantsByAssetId: { "programme-1": grant("programme-1"), "continuity-1": grant("continuity-1") },
    territory: "ZA", deliveryMode: "linear",
    continuityAssetId: "continuity-1",
    ...overrides
  };
}

test("preflight returns a rights-cleared scheduled item", () => {
  const result = preflightNext(input());
  assert.equal(result.state, "ready");
  assert.equal(result.mode, "scheduled");
  assert.equal(result.assetId, "programme-1");
  assert.ok(result.transitionId);
});

test("preflight selects approved continuity when programme rights fail", () => {
  const result = preflightNext(input({ grantsByAssetId: { "programme-1": [], "continuity-1": grant("continuity-1") } }));
  assert.equal(result.state, "ready");
  assert.equal(result.mode, "continuity");
  assert.equal(result.assetId, "continuity-1");
});

test("preflight blocks rather than emitting unlicensed content when fallback is not cleared", () => {
  const result = preflightNext(input({ grantsByAssetId: { "programme-1": [], "continuity-1": [] } }));
  assert.equal(result.state, "blocked");
  assert.match(result.reason, /no rights-cleared continuity asset/);
});

test("preflight rejects an asset belonging to another tenant", () => {
  const result = preflightNext(input({ assetsById: { "programme-1": { ...approved("programme-1"), tenantId: "tenant-kora" }, "continuity-1": approved("continuity-1") } }));
  assert.equal(result.mode, "continuity");
  assert.equal(result.assetId, "continuity-1");
});

test("preflight requires a channel and published schedule version identity", () => {
  assert.throws(() => preflightNext(input({ channelId: null })));
});
