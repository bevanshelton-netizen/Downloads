import { createHash } from "node:crypto";

const QUEUE = "iza-tv-media";
const BUCKET = "iza-tv-media";

function isSafePrivateRenditionKey(key, prefix) {
  if (typeof key !== "string" || !key.startsWith(prefix)) return false;
  const relative = key.slice(prefix.length);
  const parts = relative.split("/");
  return parts.length >= 1 && parts.every(part => part !== "." && part !== ".." && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(part));
}

function validatePackagedHls(packaged, { tenantId, assetId }) {
  const prefix = `tenant/${tenantId}/assets/${assetId}/hls/`;
  if (!packaged || !Array.isArray(packaged.objects) || packaged.objects.length === 0 ||
      !Number.isFinite(packaged.probe?.durationSeconds) || packaged.probe.durationSeconds <= 0 ||
      packaged.probe.durationSeconds > 4 * 60 * 60 ||
      typeof packaged.probe.videoCodec !== "string" || !/^[A-Za-z0-9_.-]{1,32}$/.test(packaged.probe.videoCodec) ||
      packaged.masterPlaylistKey !== prefix + "master.m3u8" ||
      !Array.isArray(packaged.renditions) || packaged.renditions.length === 0) {
    throw new Error("INVALID_MEDIA_PROCESSOR_OUTPUT");
  }
  const byKey = new Map();
  for (const item of packaged.objects) {
    if (!item || !isSafePrivateRenditionKey(item.key, prefix) ||
        !(item.bytes instanceof Uint8Array) || item.bytes.byteLength === 0 ||
        !["application/vnd.apple.mpegurl", "video/mp2t"].includes(item.contentType) ||
        (item.key.endsWith(".m3u8") && item.contentType !== "application/vnd.apple.mpegurl") ||
        (item.key.endsWith(".ts") && item.contentType !== "video/mp2t") ||
        (!item.key.endsWith(".m3u8") && !item.key.endsWith(".ts")) ||
        byKey.has(item.key)) {
      throw new Error("INVALID_RENDITION_OBJECT");
    }
    byKey.set(item.key, item);
  }
  const master = byKey.get(packaged.masterPlaylistKey);
  if (!master) throw new Error("MASTER_PLAYLIST_NOT_PACKAGED");
  const masterText = Buffer.from(master.bytes).toString("utf8");
  if (!masterText.startsWith("#EXTM3U") || masterText.includes("#EXT-X-ENDLIST")) {
    throw new Error("MASTER_PLAYLIST_INVALID");
  }
  const expectedPlaylists = new Set();
  for (const rendition of packaged.renditions) {
    if (!rendition || !/^[a-z0-9]+p$/.test(rendition.name || "") ||
        !Number.isSafeInteger(rendition.width) || rendition.width <= 0 ||
        !Number.isSafeInteger(rendition.height) || rendition.height <= 0 ||
        !Number.isSafeInteger(rendition.bandwidth) || rendition.bandwidth <= 0 ||
        !Number.isSafeInteger(rendition.segmentCount) || rendition.segmentCount <= 0 ||
        !Number.isFinite(rendition.packagedDurationSeconds) || rendition.packagedDurationSeconds <= 0 ||
        rendition.playlistKey !== prefix + rendition.name + "/index.m3u8" ||
        expectedPlaylists.has(rendition.playlistKey)) {
      throw new Error("INVALID_RENDITION_MANIFEST");
    }
    expectedPlaylists.add(rendition.playlistKey);
    const playlist = byKey.get(rendition.playlistKey);
    if (!playlist) throw new Error("RENDITION_PLAYLIST_MISSING");
    const playlistText = Buffer.from(playlist.bytes).toString("utf8");
    if (!playlistText.startsWith("#EXTM3U") || !playlistText.includes("#EXT-X-ENDLIST")) {
      throw new Error("RENDITION_PLAYLIST_INCOMPLETE");
    }
    const segmentNames = playlistText.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith("#"));
    const durations = [...playlistText.matchAll(/#EXTINF:([0-9.]+),/g)].map(x => Number(x[1]));
    if (segmentNames.length !== rendition.segmentCount || durations.length !== segmentNames.length ||
        durations.some(x => !Number.isFinite(x) || x <= 0) ||
        segmentNames.some(name => name.includes("/") || name.includes("\\") || name.includes("..") ||
          !/^[A-Za-z0-9_.-]+\.ts$/.test(name) ||
          !byKey.has(prefix + rendition.name + "/" + name))) {
      throw new Error("RENDITION_SEGMENT_VALIDATION_FAILED");
    }
    const total = durations.reduce((sum, value) => sum + value, 0);
    if (Math.abs(total - rendition.packagedDurationSeconds) > 0.25) {
      throw new Error("RENDITION_DURATION_MISMATCH");
    }
    if (!masterText.split(/\r?\n/).includes(rendition.name + "/index.m3u8")) {
      throw new Error("MASTER_RENDITION_REFERENCE_MISSING");
    }
  }
  const referenced = masterText.split(/\r?\n/).filter(line => line && !line.startsWith("#"));
  if (referenced.length !== expectedPlaylists.size ||
      referenced.some(path => !expectedPlaylists.has(prefix + path))) {
    throw new Error("MASTER_RENDITION_SET_MISMATCH");
  }
  return true;
}

function parsePayload(job) {
  if (!job || typeof job.id !== "string" || typeof job.payload_json !== "string") {
    throw new Error("INVALID_QUEUE_JOB");
  }
  let payload;
  try { payload = JSON.parse(job.payload_json); }
  catch { throw new Error("INVALID_MEDIA_JOB_JSON"); }
  if (payload?.type !== "iza-tv.media.process.v1" || payload.brandId !== "iza-tv" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.tenantId || "") ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.assetId || "") || payload.source?.bucket !== BUCKET ||
      typeof payload.source?.key !== "string" || payload.source.key !== `tenant/${payload.tenantId}/assets/${payload.assetId}/source` ||
      !/^[a-f0-9]{64}$/.test(payload.source.sha256 || "") || !Number.isSafeInteger(payload.source.sizeBytes) || payload.source.sizeBytes <= 0) {
    throw new Error("INVALID_IZA_TV_MEDIA_JOB");
  }
  return payload;
}

async function jsonRequest(fetchImpl, url, serviceKey, body) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "x-izakhono-key": serviceKey, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`QUEUE_NODE_HTTP_${response.status}`);
  return data;
}

export function createQueueWorkerAdapter({ baseUrl, serviceKey, workerId, fetchImpl = fetch }) {
  if (!baseUrl || !serviceKey || !workerId) throw new Error("QUEUE_WORKER_CONFIGURATION_REQUIRED");
  const root = baseUrl.replace(/\/$/, "");
  return {
    async lease({ leaseSeconds = 3600 } = {}) {
      const result = await jsonRequest(fetchImpl, `${root}/v1/queues/${QUEUE}/lease`, serviceKey, { worker: workerId, leaseSeconds });
      return result.job || null;
    },
    ack(jobId) {
      return jsonRequest(fetchImpl, `${root}/v1/jobs/${encodeURIComponent(jobId)}/ack`, serviceKey, { worker: workerId });
    },
    fail(jobId, error, retryDelaySeconds = 60) {
      return jsonRequest(fetchImpl, `${root}/v1/jobs/${encodeURIComponent(jobId)}/fail`, serviceKey, {
        worker: workerId, error: String(error?.message || error || "processing failed").slice(0, 3000), retryDelaySeconds
      });
    }
  };
}

export function createObjectNodeWorkerAdapter({ baseUrl, serviceKey, fetchImpl = fetch }) {
  if (!baseUrl || typeof serviceKey !== "string" || !serviceKey.trim() || typeof fetchImpl !== "function") {
    throw new Error("OBJECT_NODE_CONFIGURATION_REQUIRED");
  }
  let parsedRoot;
  try { parsedRoot = new URL(baseUrl); } catch { throw new Error("OBJECT_NODE_BASE_URL_INVALID"); }
  if (!["http:", "https:"].includes(parsedRoot.protocol) || parsedRoot.username || parsedRoot.password ||
      parsedRoot.search || parsedRoot.hash) {
    throw new Error("OBJECT_NODE_BASE_URL_INVALID");
  }
  const root = parsedRoot.toString().replace(/\/$/, "");
  const headers = { "x-izakhono-key": serviceKey };
  function objectUrl(bucket, key) {
    if (bucket !== BUCKET || typeof key !== "string" ||
        !key.startsWith("tenant/") || key.includes(String.fromCharCode(92)) ||
        key.split("/").some(part => !part || part === "." || part === ".." ||
          !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(part))) {
      throw new Error("OBJECT_NODE_KEY_SCOPE_INVALID");
    }
    return `${root}/v1/object/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
  return {
    async getObject({ bucket, key }) {
      const response = await fetchImpl(objectUrl(bucket, key), { headers, redirect: "error" });
      if (!response.ok) throw new Error(`OBJECT_NODE_GET_HTTP_${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
    async putObject({ bucket = BUCKET, key, bytes, contentType }) {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 ||
          !["application/vnd.apple.mpegurl", "video/mp2t"].includes(contentType)) {
        throw new Error("OBJECT_NODE_PUT_PAYLOAD_INVALID");
      }
      const response = await fetchImpl(objectUrl(bucket, key), {
        method: "PUT", headers: { ...headers, "content-type": contentType },
        body: bytes, redirect: "error"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`OBJECT_NODE_PUT_HTTP_${response.status}`);
      if ((result.sha256 !== undefined && result.sha256 !== createHash("sha256").update(bytes).digest("hex")) ||
          (result.sizeBytes !== undefined && result.sizeBytes !== bytes.byteLength)) {
        throw new Error("OBJECT_NODE_PUT_RECEIPT_MISMATCH");
      }
      return result;
    }
  };
}

/**
 * One leased job per invocation. The processor writes only private objects.
 * Rights are checked both before work and before metadata commit. A database
 * adapter must persist the resulting rendition metadata before the queue ACK.
 */
export async function processOneMediaJob({
  queue, objectStore, processor, rightsCheck, recordAsset,
  now = new Date()
}) {
  if (!queue?.lease || !queue?.ack || !queue?.fail || !objectStore?.getObject ||
      !objectStore?.putObject || typeof processor !== "function" ||
      typeof rightsCheck !== "function" || typeof recordAsset !== "function") {
    throw new Error("MEDIA_WORKER_DEPENDENCIES_REQUIRED");
  }
  const leased = await queue.lease();
  if (!leased) return { state: "idle" };

  let payload;
  try {
    payload = parsePayload(leased);
    const scope = Object.freeze({ tenantId: payload.tenantId, brandId: "iza-tv", assetId: payload.assetId });
    if (!await rightsCheck({ ...scope, phase: "before-processing", at: new Date(now) })) {
      throw new Error("RIGHTS_PREFLIGHT_BLOCKED");
    }

    const source = await objectStore.getObject(payload.source);
    const digest = createHash("sha256").update(source).digest("hex");
    if (digest !== payload.source.sha256 || source.byteLength !== Number(payload.source.sizeBytes)) {
      throw new Error("SOURCE_PROVENANCE_MISMATCH");
    }

    const packaged = await processor({ bytes: source, payload, scope });
    validatePackagedHls(packaged, { tenantId: payload.tenantId, assetId: payload.assetId });
    // Validate the complete rendition graph before writing any object. A malformed
    // late playlist must not leave a partially uploaded private package behind.
    for (const item of packaged.objects) {
      await objectStore.putObject({ bucket: BUCKET, ...item });
    }
    if (!await rightsCheck({ ...scope, phase: "before-catalogue-commit", at: new Date() })) {
      throw new Error("RIGHTS_COMMIT_BLOCKED");
    }
    const record = {
      ...scope,
      sourceSha256: digest,
      masterPlaylistKey: packaged.masterPlaylistKey,
      renditions: packaged.renditions || [],
      probe: packaged.probe,
      processedAt: new Date().toISOString(),
      state: "processed-private",
      publishable: false
    };
    await recordAsset(record);
    await queue.ack(leased.id);
    return { state: "processed-private", jobId: leased.id, assetId: payload.assetId, publishable: false };
  } catch (error) {
    await queue.fail(leased.id, error);
    return { state: "failed-or-retry-queued", jobId: leased.id, error: error.message };
  }
}


/** Sequential poller for a supervised NODE01 worker process. */
export async function runMediaWorker({ processJob, signal, idlePollMs = 5000, onWorkerError = () => {} }) {
  if (typeof processJob !== "function" || !Number.isFinite(idlePollMs) || idlePollMs < 250) {
    throw new Error("MEDIA_WORKER_RUNNER_CONFIGURATION_INVALID");
  }
  const stats = { processed: 0, failed: 0, idlePolls: 0, infrastructureErrors: 0 };
  while (!signal?.aborted) {
    try {
      const result = await processJob();
      if (result?.state === "idle") {
        stats.idlePolls += 1;
        await new Promise(resolve => setTimeout(resolve, idlePollMs));
      } else if (result?.state === "processed-private") {
        stats.processed += 1;
      } else if (result?.state === "failed-or-retry-queued") {
        stats.failed += 1;
      }
    } catch (error) {
      stats.infrastructureErrors += 1;
      try { onWorkerError(error); } catch {}
      await new Promise(resolve => setTimeout(resolve, idlePollMs));
    }
  }
  return stats;
}
