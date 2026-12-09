import { createHash } from "node:crypto";

const QUEUE = "iza-tv-media";
const BUCKET = "iza-tv-media";

function isSafePrivateRenditionKey(key, prefix) {
  if (typeof key !== "string" || !key.startsWith(prefix)) return false;
  const relative = key.slice(prefix.length);
  const parts = relative.split("/");
  return parts.length >= 1 && parts.every(part => part !== "." && part !== ".." && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(part));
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
  if (!baseUrl || !serviceKey) throw new Error("OBJECT_NODE_CONFIGURATION_REQUIRED");
  const root = baseUrl.replace(/\/$/, "");
  const headers = { "x-izakhono-key": serviceKey };
  const objectUrl = (bucket, key) => `${root}/v1/object/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    async getObject({ bucket, key }) {
      const response = await fetchImpl(objectUrl(bucket, key), { headers });
      if (!response.ok) throw new Error(`OBJECT_NODE_GET_HTTP_${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
    async putObject({ bucket = BUCKET, key, bytes, contentType }) {
      const response = await fetchImpl(objectUrl(bucket, key), {
        method: "PUT", headers: { ...headers, "content-type": contentType || "application/octet-stream" }, body: bytes
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`OBJECT_NODE_PUT_HTTP_${response.status}`);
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
    if (!packaged || !Array.isArray(packaged.objects) || packaged.objects.length === 0 ||
        !packaged.masterPlaylistKey || !packaged.probe?.durationSeconds || !packaged.probe?.videoCodec) {
      throw new Error("INVALID_MEDIA_PROCESSOR_OUTPUT");
    }
    const prefix = `tenant/${payload.tenantId}/assets/${payload.assetId}/hls/`;
    for (const item of packaged.objects) {
      if (!isSafePrivateRenditionKey(item.key, prefix) || !(item.bytes instanceof Uint8Array) || !item.contentType) {
        throw new Error("INVALID_RENDITION_OBJECT");
      }
      await objectStore.putObject({ bucket: BUCKET, ...item });
    }
    if (packaged.masterPlaylistKey !== `${prefix}master.m3u8` ||
        !packaged.objects.some(item => item.key === packaged.masterPlaylistKey)) {
      throw new Error("MASTER_PLAYLIST_NOT_PACKAGED");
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
