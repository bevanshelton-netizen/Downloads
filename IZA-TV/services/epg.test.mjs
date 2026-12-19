import test from "node:test";
import assert from "node:assert/strict";
import { buildEpg } from "./epg.mjs";

const tenantId = "tenant-a";
const channel = { id: "iza-one", tenantId, name: "IZA-TV One" };
const entries = [
  { id: "p1", tenantId, channelId: "iza-one", assetId: "a1", title: "Africa & Beyond", description: "Stories <from> home", status: "published", startsAt: "2026-12-09T10:00:00Z", endsAt: "2026-12-09T11:00:00Z" },
  { id: "p2", tenantId, channelId: "iza-one", assetId: "a2", title: "Next", status: "published", startsAt: "2026-12-09T11:00:00Z", endsAt: "2026-12-09T12:00:00Z" },
  { id: "other", tenantId: "other-tenant", channelId: "iza-one", assetId: "x", title: "Private", status: "published", startsAt: "2026-12-09T10:00:00Z", endsAt: "2026-12-09T11:00:00Z" }
];

test("EPG is deterministic UTC XMLTV and tenant scoped", () => {
  const result = buildEpg({ tenantId, channel, entries, from: "2026-12-09T10:00:00Z", to: "2026-12-09T12:00:00Z", generatedAt: "2026-12-09T09:00:00Z" });
  assert.equal(result.programmeCount, 2);
  assert.equal(result.programmes[0].startUtc, "20261209100000 +0000");
  assert.match(result.xmltv, /Africa &amp; Beyond/);
  assert.doesNotMatch(result.xmltv, /Private/);
});

test("EPG rejects cross-tenant channel and overlapping schedule", () => {
  assert.throws(() => buildEpg({ tenantId, channel: { ...channel, tenantId: "other" }, entries, from: "2026-12-09T10:00:00Z", to: "2026-12-09T12:00:00Z" }), /EPG_TENANT_CHANNEL_MISMATCH/);
  const overlap = [...entries.slice(0, 2), { ...entries[1], id: "p3", startsAt: "2026-12-09T10:30:00Z", endsAt: "2026-12-09T11:30:00Z" }];
  assert.throws(() => buildEpg({ tenantId, channel, entries: overlap, from: "2026-12-09T10:00:00Z", to: "2026-12-09T12:00:00Z" }), /EPG_SCHEDULE_OVERLAP/);
});

test("EPG rejects draft and invalid windows", () => {
  assert.throws(() => buildEpg({ tenantId, channel, entries: [{ ...entries[0], status: "draft" }], from: "2026-12-09T10:00:00Z", to: "2026-12-09T12:00:00Z" }), /EPG_ENTRY_NOT_PUBLISHED/);
  assert.throws(() => buildEpg({ tenantId, channel, entries, from: "2026-12-09T12:00:00Z", to: "2026-12-09T10:00:00Z" }), /INVALID_EPG_WINDOW/);
});
