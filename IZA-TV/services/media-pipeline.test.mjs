import test from "node:test";
import assert from "node:assert/strict";
import { ingestMedia, createObjectNodeAdapter, createQueueNodeAdapter } from "./media-pipeline.mjs";

const auth = { authenticated: true, brandId: "iza-tv", tenantId: "tenant-a" };

test("ingest stores private source, verifies SHA-256 and queues processing", async () => {
  const calls = [];
  const objectNode = {
    async ensureBucket() { calls.push("bucket"); },
    async putSource(input) {
      calls.push(input);
      return { sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", sizeBytes: 3 };
    }
  };
  const queueNode = { async enqueue(job) { calls.push(job); return { job: { id: "job-1" } }; } };
  const result = await ingestMedia({ authContext: auth, assetId: "asset-01", bytes: Buffer.from("abc"), contentType: "video/mp4", objectNode, queueNode });
  assert.equal(result.state, "ingested");
  assert.equal(result.processingState, "queued");
  assert.equal(result.publishable, false);
  assert.equal(result.queueJob, "job-1");
  assert.equal(calls[1].key, "tenant/tenant-a/assets/asset-01/source");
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
    return { ok: true, json: async () => url.includes("/object/") ? { sha256: "x", sizeBytes: 3 } : { job: { id: "j" } } };
  };
  const object = createObjectNodeAdapter({ baseUrl: "http://object", serviceKey: "secret", fetchImpl });
  await object.ensureBucket();
  await object.putSource({ key: "tenant/t/assets/a/source", bytes: Buffer.from("abc"), contentType: "video/mp4" });
  const queue = createQueueNodeAdapter({ baseUrl: "http://queue", serviceKey: "secret", fetchImpl });
  await queue.enqueue({ uniqueKey: "k", assetId: "a" });
  assert.equal(requests.length, 3);
  assert.equal(requests[0].options.headers["x-izakhono-key"], "secret");
  assert.match(requests[1].url, /\/v1\/object\/iza-tv-media\/tenant\/t\/assets\/a\/source$/);
  assert.match(requests[2].url, /\/v1\/queues\/iza-tv-media\/jobs$/);
});
