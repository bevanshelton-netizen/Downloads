import test from "node:test";
import assert from "node:assert/strict";
import { ingestMedia, createObjectNodeAdapter, createQueueNodeAdapter } from "./media-pipeline.mjs";
import { createHash } from "node:crypto";

const tenantId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";
const auth = { authenticated: true, brandId: "iza-tv", tenantId };

test("ingest stores private source, verifies SHA-256 and queues processing", async () => {
  const calls = [];
  const objectNode = {
    async ensureBucket() { calls.push("bucket"); },
    async putSource(input) {
      calls.push(input);
      return { sha256: createHash("sha256").update(input.bytes).digest("hex"), sizeBytes: input.bytes.byteLength };
    }
  };
  const queueNode = { async enqueue(job) { calls.push(job); return { job: { id: "job-1" } }; } };
  const result = await ingestMedia({ authContext: auth, assetId, bytes: Buffer.from("abc"), contentType: "video/mp4", objectNode, queueNode });
  assert.equal(result.state, "ingested");
  assert.equal(result.processingState, "queued");
  assert.equal(result.publishable, false);
  assert.equal(result.queueJob, "job-1");
  assert.equal(calls[1].key, `tenant/${tenantId}/assets/${assetId}/source`);
  assert.equal(calls[2].type, "iza-tv.media.process.v1");
});

test("ingest rejects cross-brand or missing authentication", async () => {
  await assert.rejects(() => ingestMedia({ authContext: { ...auth, brandId: "kora" }, bytes: Buffer.from("x"), contentType: "video/mp4", objectNode: {}, queueNode: {} }), /IZA_TV_AUTHENTICATED_TENANT_REQUIRED/);
});

test("ingest rejects unsupported types and empty payloads", async () => {
  const deps = { authContext: auth, objectNode: {}, queueNode: {} };
  await assert.rejects(() => ingestMedia({ ...deps, bytes: Buffer.from("x"), contentType: "text/plain" }), /UNSUPPORTED_VIDEO_CONTENT_TYPE/);
  await assert.rejects(() => ingestMedia({ ...deps, bytes: Buffer.alloc(0), contentType: "video/mp4" }), /INGEST_SIZE_OUT_OF_RANGE/);
});

test("object and queue adapters use private node contracts and auth header", async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => url.includes("/object/") ? { sha256: createHash("sha256").update(options.body).digest("hex"), sizeBytes: options.body.byteLength } : { job: { id: "j" } } };
  };
  const object = createObjectNodeAdapter({ baseUrl: "http://object", serviceKey: "secret", fetchImpl });
  await object.ensureBucket();
  await object.putSource({ key: `tenant/${tenantId}/assets/${assetId}/source`, bytes: Buffer.from("abc"), contentType: "video/mp4" });
  const queue = createQueueNodeAdapter({ baseUrl: "http://queue", serviceKey: "secret", fetchImpl });
  await queue.enqueue({ uniqueKey: "k", assetId: "a" });
  assert.equal(requests.length, 3);
  assert.equal(requests[0].options.headers["x-izakhono-key"], "secret");
  assert.equal(requests[0].options.redirect, "error");
  assert.equal(requests[1].options.redirect, "error");
  assert.equal(requests[2].options.redirect, "error");
  assert.match(requests[1].url, /\/v1\/object\/iza-tv-media\/tenant\/11111111-1111-4111-8111-111111111111\/assets\/22222222-2222-4222-8222-222222222222\/source$/);
  assert.match(requests[2].url, /\/v1\/queues\/iza-tv-media\/jobs$/);
});


test("ingest rejects non-UUID tenant and asset identifiers before storage", async () => {
  const deps = {
    authContext: { ...auth, tenantId: "tenant-a" },
    bytes: Buffer.from("abc"),
    contentType: "video/mp4",
    objectNode: { ensureBucket: async () => { throw new Error("MUST_NOT_REACH_STORAGE"); } },
    queueNode: {}
  };
  await assert.rejects(ingestMedia(deps), /INVALID_TENANT_ID_UUID/);
  await assert.rejects(ingestMedia({ ...deps, authContext: auth, assetId: "asset-1" }), /INVALID_ASSET_ID_UUID/);
});


test("owned node adapters reject credentialed, query-bearing and malformed origins", () => {
  for (const baseUrl of ["https://user:pass@object.internal", "https://object.internal/?token=x", "file:///tmp/object", "not-a-url"]) {
    assert.throws(() => createObjectNodeAdapter({ baseUrl, serviceKey: "secret", fetchImpl: async () => {} }), /OBJECT_NODE_BASE_URL_INVALID/);
    assert.throws(() => createQueueNodeAdapter({ baseUrl, serviceKey: "secret", fetchImpl: async () => {} }), /QUEUE_NODE_BASE_URL_INVALID/);
  }
});

test("source object adapter rejects path traversal, wrong identifiers and invalid payload before fetch", async () => {
  let requests = 0;
  const adapter = createObjectNodeAdapter({
    baseUrl: "https://object.internal", serviceKey: "secret",
    fetchImpl: async () => { requests += 1; throw new Error("MUST_NOT_FETCH"); }
  });
  for (const key of [
    "tenant/../assets/" + assetId + "/source",
    "tenant/" + tenantId + "/assets/../../source",
    "tenant/" + tenantId + "/assets/" + assetId + "/other",
    "tenant/not-a-uuid/assets/" + assetId + "/source"
  ]) {
    await assert.rejects(adapter.putSource({ key, bytes: Buffer.from("abc"), contentType: "video/mp4" }), /SOURCE_KEY_SCOPE_INVALID/);
  }
  await assert.rejects(adapter.putSource({
    key: "tenant/" + tenantId + "/assets/" + assetId + "/source",
    bytes: Buffer.from("abc"), contentType: "text/plain"
  }), /SOURCE_PAYLOAD_INVALID/);
  assert.equal(requests, 0);
});

test("source object adapter blocks redirects and requires matching SHA-256 storage receipt", async () => {
  const key = "tenant/" + tenantId + "/assets/" + assetId + "/source";
  const redirect = createObjectNodeAdapter({
    baseUrl: "https://object.internal", serviceKey: "secret",
    fetchImpl: async (_url, options) => {
      assert.equal(options.redirect, "error");
      throw new Error("redirect blocked");
    }
  });
  await assert.rejects(redirect.putSource({ key, bytes: Buffer.from("abc"), contentType: "video/mp4" }), /redirect blocked/);

  const mismatch = createObjectNodeAdapter({
    baseUrl: "https://object.internal", serviceKey: "secret",
    fetchImpl: async () => ({ ok: true, json: async () => ({ sha256: "0".repeat(64), sizeBytes: 3 }) })
  });
  await assert.rejects(mismatch.putSource({ key, bytes: Buffer.from("abc"), contentType: "video/mp4" }), /SOURCE_RECEIPT_MISMATCH/);
});

test("queue adapter rejects redirects, failed responses and malformed enqueue receipts", async () => {
  const queue = createQueueNodeAdapter({
    baseUrl: "https://queue.internal", serviceKey: "secret",
    fetchImpl: async (_url, options) => {
      assert.equal(options.redirect, "error");
      return { ok: true, json: async () => ({ accepted: true }) };
    }
  });
  await assert.rejects(queue.enqueue({ uniqueKey: "test" }), /ENQUEUE_RECEIPT_INVALID/);
});
