import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvCataloguePublisher } from "./catalogue-publisher.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const itemId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const assetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const actorId = "editor-123";

function setup({ ready = true, rights = true, exists = true, scanEvidence = true } = {}) {
  const calls = [];
  const store = {
    async withTenant(id, operation) {
      assert.equal(id, tenantId);
      return operation({
        async query(sql, params) {
          calls.push({ sql, params });
          if (sql.includes("SELECT ci.id, ci.media_asset_id")) {
            return { rowCount: exists ? 1 : 0, rows: exists ? [{
              id: itemId, media_asset_id: assetId, publication_status: "draft",
              source_sha256: "a".repeat(64),
              processing_state: ready ? "processed-private" : "queued",
              security_scan_status: ready && scanEvidence ? "clean" : "pending",
              security_scan_evidence: ready && scanEvidence ? {
                verdict: "clean", sourceSha256: "a".repeat(64), scanner: "IZAKHONO Scanner",
                scannerVersion: "1.0", scannedAt: "2026-12-09T09:55:00.000Z"
              } : {},
              qc_status: ready ? "passed" : "pending",
              qc_evidence: ready ? {
                verdict: "passed", sourceSha256: "a".repeat(64), tool: "FFprobe",
                toolVersion: "7.1", checkedAt: "2026-12-09T09:56:00.000Z"
              } : {},
              editorial_status: ready ? "approved" : "review",
              editorial_evidence: ready ? {
                decision: "approved", reviewerId: "editor-123",
                reviewedAt: "2026-12-09T09:57:00.000Z", evidenceReference: "review-case-123"
              } : {}
            }] : [] };
          }
          if (sql.includes("SELECT id FROM iza_tv.rights_grants")) {
            return { rowCount: rights ? 1 : 0, rows: rights ? [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }] : [] };
          }
          if (sql.includes("UPDATE iza_tv.catalogue_items")) {
            return { rowCount: 1, rows: [{ id: itemId, slug: "approved-title", publication_status: "published", published_at: params[2] }] };
          }
          if (sql.includes("INSERT INTO iza_tv.audit_events")) return { rowCount: 1, rows: [] };
          throw new Error("UNEXPECTED_SQL");
        }
      });
    }
  };
  return { publisher: createIzaTvCataloguePublisher({ store, tenantId }), calls };
}

test("publishes only a processed, QC-passed, editorially approved item with current rights", async () => {
  const { publisher, calls } = setup();
  const result = await publisher.publish({
    catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod",
    actorId, now: "2026-12-09T10:00:00.000Z"
  });
  assert.equal(result.publication_status, "published");
  assert.equal(calls.length, 4);
  assert.ok(calls[0].sql.includes("FOR UPDATE OF ci, a"));
  assert.equal(calls[1].params[1], assetId);
  assert.deepEqual(calls[1].params.slice(2, 4), ["ZA", "vod"]);
  assert.ok(calls[2].sql.includes("publication_status = 'published'"));
  assert.ok(calls[3].sql.includes("catalogue.publish"));
  assert.equal(calls[3].params[2], actorId);
});

test("does not publish when media is not ready or editorial approval is missing", async () => {
  const { publisher, calls } = setup({ ready: false });
  await assert.rejects(publisher.publish({
    catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod", actorId
  }), /ASSET_NOT_APPROVED_FOR_PUBLICATION/);
  assert.equal(calls.length, 1);
});

test("does not publish without current territory and delivery rights", async () => {
  const { publisher, calls } = setup({ rights: false });
  await assert.rejects(publisher.publish({
    catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod", actorId
  }), /RIGHTS_NOT_CLEARED/);
  assert.equal(calls.length, 2);
});

test("does not publish a missing item", async () => {
  const { publisher, calls } = setup({ exists: false });
  await assert.rejects(publisher.publish({
    catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod", actorId
  }), /ITEM_NOT_FOUND/);
  assert.equal(calls.length, 1);
});

test("rejects invalid publication identifiers, rights scope, actor and time", async () => {
  const { publisher } = setup();
  await assert.rejects(publisher.publish({ catalogueItemId: "bad", territory: "ZA", deliveryMode: "vod", actorId }), /ITEM_UUID_REQUIRED/);
  await assert.rejects(publisher.publish({ catalogueItemId: itemId, territory: "Z/A", deliveryMode: "vod", actorId }), /RIGHTS_SCOPE_INVALID/);
  await assert.rejects(publisher.publish({ catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod", actorId: "" }), /ACTOR_REQUIRED/);
  await assert.rejects(publisher.publish({ catalogueItemId: itemId, territory: "ZA", deliveryMode: "vod", actorId, now: "not-a-date" }), /TIME_INVALID/);
});
