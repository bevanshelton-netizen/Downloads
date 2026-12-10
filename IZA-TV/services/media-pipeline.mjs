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

function parseNodeBaseUrl(baseUrl, label) {
  let parsed;
  try { parsed = new URL(baseUrl); } catch { throw new Error(label + "_BASE_URL_INVALID"); }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.search || parsed.hash) throw new Error(label + "_BASE_URL_INVALID");
  return parsed.toString().replace(/\/$/, "");
}

function safeSourceKey(key) {
  const match = typeof key === "string" && key.match(/^tenant\/([0-9a-f-]{36})\/assets\/([0-9a-f-]{36})\/source$/i);
  if (!match ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(match[1]) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(match[2])) {
    throw new Error("OBJECT_NODE_SOURCE_KEY_SCOPE_INVALID");
  }
  return key.split("/").map(encodeURIComponent).join("/");
}

/** Adapter for the existing private IZAKHONO OBJECT NODE API. */
export function createObjectNodeAdapter({ baseUrl, serviceKey, fetchImpl = fetch }) {
  if (typeof serviceKey !== "string" || !serviceKey.trim() || typeof fetchImpl !== "function") {
    throw new Error("OBJECT_NODE_CONFIGURATION_REQUIRED");
  }
  const root = parseNodeBaseUrl(baseUrl, "OBJECT_NODE");
  const headers = { "x-izakhono-key": serviceKey };
  return {
    async ensureBucket() {
      const response = await fetchImpl(`${root}/v1/buckets`, {
        method: "POST", headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ name: BUCKET }), redirect: "error"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`OBJECT_NODE_BUCKET_HTTP_${response.status}`);
      return result;
    },
    async putSource({ key, bytes, contentType }) {
      const encodedKey = safeSourceKey(key);
      if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_INGEST_BYTES ||
          !/^video\/(mp4|webm|quicktime|x-matroska)$/.test(contentType || "")) {
        throw new Error("OBJECT_NODE_SOURCE_PAYLOAD_INVALID");
      }
      const response = await fetchImpl(`${root}/v1/object/${BUCKET}/${encodedKey}`, {
        method: "PUT", headers: { ...headers, "content-type": contentType },
        body: bytes, redirect: "error"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`OBJECT_NODE_SOURCE_PUT_HTTP_${response.status}`);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (result.sha256 !== digest || Number(result.sizeBytes) !== bytes.byteLength) {
        throw new Error("OBJECT_NODE_SOURCE_RECEIPT_MISMATCH");
      }
      return result;
    }
  };
}

/** Adapter for IZAKHONO QUEUE NODE; payloads contain references, never media bytes. */
export function createQueueNodeAdapter({ baseUrl, serviceKey, fetchImpl = fetch }) {
  if (typeof serviceKey !== "string" || !serviceKey.trim() || typeof fetchImpl !== "function") {
    throw new Error("QUEUE_NODE_CONFIGURATION_REQUIRED");
  }
  const root = parseNodeBaseUrl(baseUrl, "QUEUE_NODE");
  return {
    async enqueue(job) {
      const response = await fetchImpl(`${root}/v1/queues/${QUEUE}/jobs`, {
        method: "POST",
        headers: { "x-izakhono-key": serviceKey, "content-type": "application/json" },
        body: JSON.stringify({
          uniqueKey: job.uniqueKey,
          maxAttempts: 8,
          payload: job
        }),
        redirect: "error"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`QUEUE_NODE_ENQUEUE_HTTP_${response.status}`);
      if (!result.job || typeof result.job.id !== "string" || !result.job.id.trim()) {
        throw new Error("QUEUE_NODE_ENQUEUE_RECEIPT_INVALID");
      }
      return result;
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
  if (!objectNode?.ensureBucket || !objectNode?.putSource || !queueNode?.enqueue) {
    throw new Error("MEDIA_INGEST_ADAPTERS_REQUIRED");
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
