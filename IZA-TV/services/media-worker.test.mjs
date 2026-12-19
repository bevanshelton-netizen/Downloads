import test from "node:test";
import assert from "node:assert/strict";
import { createQueueWorkerAdapter, createObjectNodeWorkerAdapter, processOneMediaJob, runMediaWorker } from "./media-worker.mjs";
import { createHash } from "node:crypto";

const source = Buffer.from("source-video-bytes");
const digest = createHash("sha256").update(source).digest("hex");
const tenantId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";
const payload = {
  type: "iza-tv.media.process.v1", brandId: "iza-tv", tenantId, assetId,
  source: { bucket: "iza-tv-media", key: `tenant/${tenantId}/assets/${assetId}/source`, sha256: digest, sizeBytes: source.length }
};
function setup(overrides = {}) {
  const calls = [];
  const queue = {
    async lease() { return { id: "job-1", payload_json: JSON.stringify(payload) }; },
    async ack(id) { calls.push(["ack", id]); },
    async fail(id, error) { calls.push(["fail", id, error.message]); }
  };
  const objectStore = {
    async getObject() { return new Uint8Array(source); },
    async putObject(item) { calls.push(["put", item.key]); }
  };
  const processor = async () => ({
    probe: { durationSeconds: 42, videoCodec: "h264" },
    masterPlaylistKey: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
    renditions: [{ name: "720p", width: 1280, height: 720, bandwidth: 3000000,
      playlistKey: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
      segmentCount: 1, packagedDurationSeconds: 42 }],
    objects: [
      { key: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
        bytes: Buffer.from("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720\n720p/index.m3u8\n"),
        contentType: "application/vnd.apple.mpegurl" },
      { key: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
        bytes: Buffer.from("#EXTM3U\n#EXTINF:42.0,\nsegment_00000.ts\n#EXT-X-ENDLIST\n"),
        contentType: "application/vnd.apple.mpegurl" },
      { key: `tenant/${tenantId}/assets/${assetId}/hls/720p/segment_00000.ts`,
        bytes: Buffer.from("segment"), contentType: "video/mp2t" }
    ]
  });
  const config = {
    queue, objectStore, processor,
    rightsCheck: async () => true,
    recordAsset: async value => calls.push(["record", value.state, value.publishable]),
    ...overrides
  };
  return { calls, config };
}

test("worker verifies source, stores private HLS objects, commits metadata, then ACKs", async () => {
  const { calls, config } = setup();
  const result = await processOneMediaJob(config);
  assert.equal(result.state, "processed-private");
  assert.deepEqual(calls.map(x => x[0]), ["put", "put", "put", "record", "ack"]);
  assert.equal(calls[3][1], "processed-private");
  assert.equal(calls[3][2], false);
});

test("worker fails closed when rights are not cleared", async () => {
  const { calls, config } = setup({ rightsCheck: async () => false });
  const result = await processOneMediaJob(config);
  assert.equal(result.state, "failed-or-retry-queued");
  assert.equal(calls[0][0], "fail");
  assert.equal(calls.some(x => x[0] === "put"), false);
});

test("worker rejects source hash mismatch and does not commit", async () => {
  const { calls, config } = setup({ objectStore: { getObject: async () => Buffer.from("tampered"), putObject: async () => {} } });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /SOURCE_PROVENANCE_MISMATCH/);
  assert.equal(calls[0][0], "fail");
});

test("worker rejects rendition keys outside the tenant asset prefix", async () => {
  const { calls, config } = setup({ processor: async () => ({
    probe: { durationSeconds: 1, videoCodec: "h264" }, masterPlaylistKey: `tenant/11111111-1111-4111-8111-111111111112/assets/${assetId}/hls/master.m3u8`,
    objects: [{ key: `tenant/11111111-1111-4111-8111-111111111112/assets/${assetId}/hls/master.m3u8`, bytes: Buffer.from("x"), contentType: "x" }]
  }) });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /INVALID_MEDIA_PROCESSOR_OUTPUT|INVALID_RENDITION_OBJECT/);
  assert.equal(calls.some(x => x[0] === "record"), false);
});

test("queue and object adapters follow owned node API contracts", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/lease")) return { ok: true, json: async () => ({ job: null }) };
    if (options.method === "PUT") return { ok: true, json: async () => ({ sha256: digest, sizeBytes: source.length }) };
    return { ok: true, arrayBuffer: async () => source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) };
  };
  const queue = createQueueWorkerAdapter({ baseUrl: "http://queue", serviceKey: "secret", workerId: "worker-1", fetchImpl });
  assert.equal(await queue.lease(), null);
  const object = createObjectNodeWorkerAdapter({ baseUrl: "http://object", serviceKey: "secret", fetchImpl });
  await object.getObject(payload.source);
  await object.putObject({ key: `tenant/${tenantId}/assets/${assetId}/hls/a.ts`, bytes: source, contentType: "video/mp2t" });
  assert.equal(calls[0].options.headers["x-izakhono-key"], "secret");
  assert.match(calls[1].url, /tenant\/11111111-1111-4111-8111-111111111111\/assets\/22222222-2222-4222-8222-222222222222\/source$/);
  assert.equal(calls[2].options.method, "PUT");
});


test("supervised worker poller stops cleanly on abort and reports activity", async () => {
  const controller = new AbortController();
  let calls = 0;
  const running = runMediaWorker({
    signal: controller.signal,
    idlePollMs: 250,
    processJob: async () => { calls += 1; return { state: "idle" }; }
  });
  await new Promise(resolve => setTimeout(resolve, 20));
  controller.abort();
  const stats = await running;
  assert.ok(calls >= 1);
  assert.equal(stats.idlePolls, calls);
  assert.equal(stats.infrastructureErrors, 0);
});

test("worker rejects non-UUID tenant and asset IDs in queued jobs", async () => {
  for (const patch of [{ tenantId: "tenant-a" }, { assetId: "asset-01" }]) {
    const { calls, config } = setup({
      queue: {
        lease: async () => ({ id: "job-invalid", payload_json: JSON.stringify({ ...payload, ...patch }) }),
        ack: async id => calls.push(["ack", id]),
        fail: async (id, error) => calls.push(["fail", id, error.message])
      }
    });
    const result = await processOneMediaJob(config);
    assert.match(result.error, /INVALID_IZA_TV_MEDIA_JOB/);
    assert.equal(calls[0][0], "fail");
  }
});

test("worker rejects tenant path prefix tricks in queued jobs", async () => {
  const { calls, config } = setup({
    queue: {
      lease: async () => ({
        id: "job-evil",
        payload_json: JSON.stringify({ ...payload, source: { ...payload.source, key: payload.source.key + "-other" } })
      }),
      ack: async id => calls.push(["ack", id]),
      fail: async (id, error) => calls.push(["fail", id, error.message])
    }
  });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /INVALID_IZA_TV_MEDIA_JOB/);
  assert.equal(calls[0][0], "fail");
});


test("worker does not ACK when private metadata commit fails", async () => {
  const { calls, config } = setup({ recordAsset: async () => { throw new Error("DATABASE_COMMIT_FAILED"); } });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /DATABASE_COMMIT_FAILED/);
  assert.equal(calls.some(x => x[0] === "ack"), false);
  assert.equal(calls.at(-1)[0], "fail");
});

test("worker rechecks rights immediately before metadata commit", async () => {
  let checks = 0;
  const { calls, config } = setup({ rightsCheck: async () => { checks += 1; return checks === 1; } });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /RIGHTS_COMMIT_BLOCKED/);
  assert.equal(checks, 2);
  assert.equal(calls.some(x => x[0] === "record"), false);
  assert.equal(calls.some(x => x[0] === "ack"), false);
});

test("worker rejects traversal in a private rendition object key", async () => {
  const { calls, config } = setup({
    processor: async () => ({
      probe: { durationSeconds: 42, videoCodec: "h264" },
      masterPlaylistKey: "tenant/" + tenantId + "/assets/" + assetId + "/hls/master.m3u8",
      objects: [{
        key: "tenant/" + tenantId + "/assets/" + assetId + "/hls/720p/../secret.ts",
        bytes: Buffer.from("bad"), contentType: "video/mp2t"
      }]
    })
  });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /INVALID_MEDIA_PROCESSOR_OUTPUT|INVALID_RENDITION_OBJECT/);
  assert.equal(calls.some(x => x[0] === "record"), false);
});


test("worker validates the complete HLS rendition graph before uploading any object", async () => {
  const { calls, config } = setup({
    processor: async () => ({
      probe: { durationSeconds: 42, videoCodec: "h264" },
      masterPlaylistKey: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
      renditions: [{ name: "720p", width: 1280, height: 720, bandwidth: 3000000,
        playlistKey: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
        segmentCount: 1, packagedDurationSeconds: 6 }],
      objects: [
        { key: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
          bytes: Buffer.from("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720\n720p/index.m3u8\n"),
          contentType: "application/vnd.apple.mpegurl" },
        { key: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
          bytes: Buffer.from("#EXTM3U\n#EXTINF:6.0,\nsegment_00000.ts\n#EXT-X-ENDLIST\n"),
          contentType: "application/vnd.apple.mpegurl" },
        { key: `tenant/${tenantId}/assets/${assetId}/hls/720p/segment_00000.ts`,
          bytes: Buffer.from("segment"), contentType: "video/mp2t" }
      ]
    })
  });
  const result = await processOneMediaJob(config);
  assert.equal(result.state, "processed-private");
  assert.equal(calls.filter(x => x[0] === "put").length, 3);
});

test("worker rejects missing HLS segment before uploading any rendition object", async () => {
  const { calls, config } = setup({
    processor: async () => ({
      probe: { durationSeconds: 42, videoCodec: "h264" },
      masterPlaylistKey: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
      renditions: [{ name: "720p", width: 1280, height: 720, bandwidth: 3000000,
        playlistKey: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
        segmentCount: 1, packagedDurationSeconds: 6 }],
      objects: [
        { key: `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`,
          bytes: Buffer.from("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720\n720p/index.m3u8\n"),
          contentType: "application/vnd.apple.mpegurl" },
        { key: `tenant/${tenantId}/assets/${assetId}/hls/720p/index.m3u8`,
          bytes: Buffer.from("#EXTM3U\n#EXTINF:6.0,\nsegment_00000.ts\n#EXT-X-ENDLIST\n"),
          contentType: "application/vnd.apple.mpegurl" }
      ]
    })
  });
  const result = await processOneMediaJob(config);
  assert.match(result.error, /RENDITION_SEGMENT_VALIDATION_FAILED/);
  assert.equal(calls.some(x => x[0] === "put"), false);
  assert.equal(calls.some(x => x[0] === "record"), false);
});

test("worker rejects duplicate rendition object keys and invalid duration metadata", async () => {
  for (const invalid of [
    { duration: Number.NaN, duplicate: false },
    { duration: 10, duplicate: true }
  ]) {
    const { calls, config } = setup({
      processor: async () => {
        const key = `tenant/${tenantId}/assets/${assetId}/hls/master.m3u8`;
        const obj = { key, bytes: Buffer.from("#EXTM3U"), contentType: "application/vnd.apple.mpegurl" };
        return { probe: { durationSeconds: invalid.duration, videoCodec: "h264" },
          masterPlaylistKey: key, renditions: [{ name:"360p",width:640,height:360,bandwidth:1,
            playlistKey:`tenant/${tenantId}/assets/${assetId}/hls/360p/index.m3u8`,segmentCount:1,packagedDurationSeconds:1 }],
          objects: invalid.duplicate ? [obj,obj] : [obj] };
      }
    });
    const result = await processOneMediaJob(config);
    assert.match(result.error, /INVALID_MEDIA_PROCESSOR_OUTPUT|INVALID_RENDITION_OBJECT/);
    assert.equal(calls.some(x => x[0] === "put"), false);
  }
});

test("object adapter rejects traversal, other buckets, invalid base URLs and redirects", async () => {
  assert.throws(() => createObjectNodeWorkerAdapter({
    baseUrl: "https://user:pass@object.internal", serviceKey: "secret", fetchImpl: async () => {}
  }), /BASE_URL_INVALID/);
  const calls = [];
  const adapter = createObjectNodeWorkerAdapter({
    baseUrl: "https://object.internal",
    serviceKey: "secret",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({}) };
    }
  });
  await assert.rejects(adapter.getObject({ bucket: "other-bucket", key: payload.source.key }), /KEY_SCOPE_INVALID/);
  await assert.rejects(adapter.getObject({ bucket: "iza-tv-media", key: "tenant/../private/secret" }), /KEY_SCOPE_INVALID/);
  assert.equal(calls.length, 0);
  const redirectAdapter = createObjectNodeWorkerAdapter({
    baseUrl: "https://object.internal", serviceKey: "secret",
    fetchImpl: async (_url, options) => {
      assert.equal(options.redirect, "error");
      throw new Error("redirect blocked");
    }
  });
  await assert.rejects(redirectAdapter.getObject({
    bucket: "iza-tv-media", key: payload.source.key
  }), /redirect blocked/);
});

test("object adapter validates private HLS payload types and storage receipts", async () => {
  const adapter = createObjectNodeWorkerAdapter({
    baseUrl: "http://object.internal",
    serviceKey: "secret",
    fetchImpl: async (_url, options) => ({
      ok: true,
      json: async () => ({ sha256: "0".repeat(64), sizeBytes: options.body.byteLength })
    })
  });
  await assert.rejects(adapter.putObject({
    key: "tenant/" + tenantId + "/assets/" + assetId + "/hls/master.m3u8",
    bytes: new Uint8Array([1]), contentType: "text/plain"
  }), /PAYLOAD_INVALID/);
  await assert.rejects(adapter.putObject({
    key: "tenant/" + tenantId + "/assets/" + assetId + "/hls/master.m3u8",
    bytes: new Uint8Array([1]), contentType: "application/vnd.apple.mpegurl"
  }), /RECEIPT_MISMATCH/);
});
