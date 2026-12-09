import test from "node:test";
import assert from "node:assert/strict";
import { authorizeVODPlayback } from "./playback-gate.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const otherTenantId = "22222222-2222-4222-8222-222222222222";
const assetId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const now = new Date("2026-12-09T20:00:00.000Z");
const manifestKey = `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`;
const authContext = { authenticated: true, brandId: "iza-tv", tenantId };
const asset = {
  id: assetId, tenantId, qcStatus: "passed", editorialStatus: "approved",
  processingState: "processed-private", masterPlaylistKey: manifestKey
};
const catalogueItem = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", tenantId,
  mediaAssetId: assetId, publicationStatus: "published"
};
const grants = [{
  tenantId, assetId, status: "cleared", territories: ["ZA"],
  deliveryModes: ["ott"], startsAt: "2026-01-01T00:00:00.000Z",
  endsAt: "2027-01-01T00:00:00.000Z"
}];
const playbackProbe = {
  status: "healthy", tenantId, assetId, manifestKey,
  manifestSha256: "a".repeat(64), segmentCount: 12,
  checkedAt: "2026-12-09T19:59:30.000Z"
};
const signer = async input => {
  assert.equal(input.tenantId, tenantId);
  assert.equal(input.manifestKey, manifestKey);
  return { url: "https://media.example.test/signed/master.m3u8?token=opaque", expiresAt: "2026-12-09T20:05:00.000Z" };
};
const base = { authContext, asset, catalogueItem, grants, territory: "ZA",
  deliveryMode: "ott", playbackProbe, signPlaybackUrl: signer, now };

test("allows only a published, QC-approved, rights-cleared asset with fresh output evidence", async () => {
  const result = await authorizeVODPlayback(base);
  assert.equal(result.allowed, true);
  assert.equal(result.tenantId, tenantId);
  assert.equal(result.assetId, assetId);
  assert.equal(result.url.startsWith("https://"), true);
});

test("does not call signer when tenant scope or asset ownership is invalid", async () => {
  let calls = 0;
  const sign = async () => { calls += 1; return { url: "https://x.test", expiresAt: "2026-12-09T20:01:00Z" }; };
  await assert.rejects(() => authorizeVODPlayback({ ...base, authContext: { ...authContext, brandId: "kora" }, signPlaybackUrl: sign }), /tenant scope/i);
  await assert.rejects(() => authorizeVODPlayback({ ...base, asset: { ...asset, tenantId: otherTenantId }, signPlaybackUrl: sign }), /PLAYBACK_ASSET_TENANT_MISMATCH/);
  assert.equal(calls, 0);
});

test("blocks unpublished catalogue, unprocessed media and unapproved editorial state", async () => {
  await assert.rejects(() => authorizeVODPlayback({ ...base, catalogueItem: { ...catalogueItem, publicationStatus: "draft" } }), /PLAYBACK_CATALOGUE_NOT_PUBLISHED/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, asset: { ...asset, processingState: "queued" } }), /PLAYBACK_ASSET_NOT_READY/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, asset: { ...asset, editorialStatus: "review" } }), /PLAYBACK_ASSET_NOT_READY/);
});

test("blocks wrong tenant manifest, stale probe and incomplete output evidence", async () => {
  await assert.rejects(() => authorizeVODPlayback({ ...base, asset: { ...asset, masterPlaylistKey: `tenant/${otherTenantId}/assets/${assetId}/hls/master.m3u8` } }), /PLAYBACK_MANIFEST_SCOPE_INVALID/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, playbackProbe: { ...playbackProbe, checkedAt: "2026-12-09T19:50:00.000Z" } }), /PLAYBACK_OUTPUT_EVIDENCE_INVALID/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, playbackProbe: { ...playbackProbe, segmentCount: 0 } }), /PLAYBACK_OUTPUT_EVIDENCE_INVALID/);
});

test("blocks rights expiry, territory mismatch and delivery-mode mismatch", async () => {
  await assert.rejects(() => authorizeVODPlayback({ ...base, grants: [{ ...grants[0], endsAt: "2026-12-09T19:59:59.000Z" }] }), /PLAYBACK_RIGHTS_NOT_CLEARED/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, territory: "GB" }), /PLAYBACK_RIGHTS_NOT_CLEARED/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, deliveryMode: "linear" }), /PLAYBACK_RIGHTS_NOT_CLEARED/);
});

test("rejects unsafe signer output and never returns an HTTP URL", async () => {
  await assert.rejects(() => authorizeVODPlayback({ ...base, signPlaybackUrl: async () => ({ url: "http://media.example.test/x", expiresAt: "2026-12-09T20:02:00Z" }) }), /PLAYBACK_SIGNED_URL_INVALID/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, signPlaybackUrl: async () => ({ url: "https://media.example.test/x", expiresAt: "2026-12-09T20:30:00Z" }) }), /PLAYBACK_SIGNED_URL_INVALID/);
});

test("rejects invalid signer and time configuration", async () => {
  await assert.rejects(() => authorizeVODPlayback({ ...base, signPlaybackUrl: undefined }), /PLAYBACK_SIGNER_REQUIRED/);
  await assert.rejects(() => authorizeVODPlayback({ ...base, tokenTtlSeconds: 3600 }), /PLAYBACK_TOKEN_TTL_INVALID/);
});
