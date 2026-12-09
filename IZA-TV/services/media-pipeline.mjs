import { createHash, randomUUID } from "node:crypto";

const MAX_INGEST_BYTES = 256 * 1024 * 1024;
const BUCKET = "iza-tv-media";
const QUEUE = "iza-tv-media";

function safeUuid(value, label) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(`INVALID_${label.toUpperCase()}_UUID`);
  }
  return value;
}

async function requestJson(fetchImpl, url, options) {
  const response = await fetchImpl(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`NODE_REQUEST_FAILED_${response.status}`);
  return body;
}

/** Adapter for the existing private IZAKHONO OBJECT NODE API. */
export function createObjectNodeAdapter({ baseUrl, serviceKey, fetchImpl = fetch }) {
  if (!baseUrl || !serviceKey) throw new Error("OBJECT_NODE_CONFIGURATION_REQUIRED");
  const root = baseUrl.replace(/\/$/, "");
  const headers = { "x-izakhono-key": serviceKey };
  return {
    async ensureBucket() {
      return requestJson(fetchImpl, `${root}/v1/buckets`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ name: BUCKET })
      });
    },
    async putSource({ key, bytes, contentType }) {
      const encodedKey = key.split("/").map(encodeURIComponent).join("/");
      return requestJson(fetchImpl, `${root}/v1/object/${BUCKET}/${encodedKey}`, {
        method: "PUT",
        headers: { ...headers, "content-type": contentType },
        body: bytes
      });
    }
  };
}

/** Adapter for IZAKHONO QUEUE NODE; payloads contain references, never media bytes. */
export function createQueueNodeAdapter({ baseUrl, serviceKey, fetchImpl = fetch }) {
  if (!baseUrl || !serviceKey) throw new Error("QUEUE_NODE_CONFIGURATION_REQUIRED");
  const root = baseUrl.replace(/\/$/, "");
  return {
    enqueue(job) {
      return requestJson(fetchImpl, `${root}/v1/queues/${QUEUE}/jobs`, {
        method: "POST",
        headers: { "x-izakhono-key": serviceKey, "content-type": "application/json" },
        body: JSON.stringify({
          uniqueKey: job.uniqueKey,
          maxAttempts: 8,
          payload: job
        })
      });
    }
  };
}

/**
 * Server-only ingest entry point. Call after authenticated upload authorization.
 * The returned object is private source storage plus a queued processing request;
 * it is not a transcoded or publishable asset.
 */
export async function ingestMedia({
  authContext, assetId = randomUUID(), bytes, contentType,
  objectNode, queueNode, now = new Date()
}) {
  if (authContext?.authenticated !== true || authContext?.brandId !== "iza-tv" || !authContext?.tenantId) {
    throw new Error("IZA_TV_AUTHENTICATED_TENANT_REQUIRED");
  }
  const tenantId = safeUuid(authContext.tenantId, "tenant_id");
  const id = safeUuid(assetId, "asset_id");
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_INGEST_BYTES) {
    throw new Error("INGEST_SIZE_OUT_OF_RANGE");
  }
  if (typeof contentType !== "string" || !/^video\/(mp4|webm|quicktime|x-matroska)$/.test(contentType)) {
    throw new Error("UNSUPPORTED_VIDEO_CONTENT_TYPE");
  }
  const digest = createHash("sha256").update(bytes).digest("hex");
  const objectKey = `tenant/${tenantId}/assets/${id}/source`;
  await objectNode.ensureBucket();
  const stored = await objectNode.putSource({ key: objectKey, bytes, contentType });
  if (stored.sha256 !== digest || Number(stored.sizeBytes) !== bytes.byteLength) {
    throw new Error("OBJECT_NODE_PROVENANCE_MISMATCH");
  }
  const acceptedAt = new Date(now).toISOString();
  if (!Number.isFinite(Date.parse(acceptedAt))) throw new Error("INVALID_INGEST_TIME");
  const job = {
    type: "iza-tv.media.process.v1",
    tenantId,
    brandId: "iza-tv",
    assetId: id,
    source: { bucket: BUCKET, key: objectKey, sha256: digest, sizeBytes: bytes.byteLength, contentType },
    requestedAt: acceptedAt,
    stages: ["probe", "qc", "transcode", "package-hls", "validate-renditions"]
  };
  const queued = await queueNode.enqueue({
    uniqueKey: `iza-tv:${tenantId}:${id}:${digest}`,
    ...job
  });
  return {
    state: "ingested",
    tenantId,
    assetId: id,
    source: job.source,
    queueJob: queued.job?.id ?? null,
    processingState: "queued",
    publishable: false
  };
}

export const mediaPipelineLimits = Object.freeze({
  maxIngestBytes: MAX_INGEST_BYTES,
  bucket: BUCKET,
  queue: QUEUE,
  implementedStages: ["private-source-ingest", "sha256-provenance", "durable-job-enqueue"],
  pendingStages: ["ffprobe-validation", "qc", "transcode", "hls-packaging", "rendition-validation", "playback-probe"]
});
