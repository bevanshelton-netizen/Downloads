import test from "node:test";
import assert from "node:assert/strict";
import {
  requireTenantScope,
  isRightsCleared,
  validateSchedule,
  playoutTransitionKey
} from "./policy.mjs";

const tenantId = "tenant-iza-tv";
const asset = { id: "asset-1", tenantId, qcStatus: "passed", editorialStatus: "approved" };
const grant = {
  tenantId, assetId: "asset-1", status: "cleared",
  territories: ["ZA"], deliveryModes: ["linear"],
  startsAt: "2026-01-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z"
};

test("tenant scope rejects unauthenticated and wrong-brand contexts", () => {
  assert.throws(() => requireTenantScope({ tenantId, brandId: "kora", authenticated: true }));
  assert.throws(() => requireTenantScope({ tenantId, brandId: "iza-tv", authenticated: false }));
  assert.deepEqual(requireTenantScope({ tenantId, brandId: "iza-tv", authenticated: true }), { tenantId, brandId: "iza-tv" });
});

test("rights require editorial approval, QC, tenant match, territory, mode and active window", () => {
  const input = { asset, grants: [grant], territory: "ZA", deliveryMode: "linear", at: "2026-12-08T12:00:00Z" };
  assert.equal(isRightsCleared(input), true);
  assert.equal(isRightsCleared({ ...input, territory: "GB" }), false);
  assert.equal(isRightsCleared({ ...input, deliveryMode: "svod" }), false);
  assert.equal(isRightsCleared({ ...input, grants: [{ ...grant, tenantId: "tenant-kora" }] }), false);
  assert.equal(isRightsCleared({ ...input, asset: { ...asset, editorialStatus: "draft" } }), false);
  assert.equal(isRightsCleared({ ...input, at: "2028-01-01T00:00:00Z" }), false);
});

test("schedule validator rejects overlaps, gaps and uncleared entries", () => {
  const base = [
    { id: "a", assetId: "asset-1", startsAt: "2026-12-09T00:00:00Z", endsAt: "2026-12-09T01:00:00Z" },
    { id: "b", assetId: "asset-1", startsAt: "2026-12-09T01:00:00Z", endsAt: "2026-12-09T02:00:00Z" }
  ];
  const allowed = validateSchedule(base, { rightsForAsset: () => true, territory: "ZA", deliveryMode: "linear" });
  assert.equal(allowed.ok, true);
  const overlap = validateSchedule([{ ...base[0] }, { ...base[1], startsAt: "2026-12-09T00:30:00Z" }], { rightsForAsset: () => true, territory: "ZA", deliveryMode: "linear" });
  assert.equal(overlap.ok, false);
  const gap = validateSchedule([{ ...base[0] }, { ...base[1], startsAt: "2026-12-09T01:30:00Z" }], { rightsForAsset: () => true, territory: "ZA", deliveryMode: "linear" });
  assert.equal(gap.ok, false);
  const expired = validateSchedule(base, { rightsForAsset: () => false, territory: "ZA", deliveryMode: "linear" });
  assert.equal(expired.ok, false);
});

test("transition key is deterministic and requires all identity fields", () => {
  const args = { tenantId, channelId: "channel-1", scheduleVersionId: "v1", entryId: "entry-1", transition: "started" };
  assert.equal(playoutTransitionKey(args), playoutTransitionKey(args));
  assert.throws(() => playoutTransitionKey({ ...args, entryId: null }));
});
