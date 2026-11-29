import { createServer } from "node:http";
import { createProfile, assessReadiness } from "./engine.mjs";
import { authenticateRequest } from "./auth-client.mjs";
import { createPersistentStore } from "./persistent-store.mjs";

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8791);
const AUTH_NODE_URL = process.env.IZAKHONO_AUTH_NODE_URL || "";
const DB_PATH = process.env.IZAKHONO_CREDIT_READINESS_DB || "./data/credit-readiness.sqlite";
const ENCRYPTION_KEY = process.env.CREDIT_READINESS_ENCRYPTION_KEY || "";
const READ_PERMISSION = process.env.CREDIT_READINESS_READ_PERMISSION || "funding.profile.read";
const WRITE_PERMISSION = process.env.CREDIT_READINESS_WRITE_PERMISSION || "funding.profile.write";
const MAX_BODY = 256 * 1024;

if (!AUTH_NODE_URL) throw new Error("IZAKHONO_AUTH_NODE_URL is required");
const authUrl = new URL(AUTH_NODE_URL);
if (!["http:", "https:"].includes(authUrl.protocol)) throw new Error("IZAKHONO_AUTH_NODE_URL must use HTTP or HTTPS");
const store = createPersistentStore(DB_PATH, ENCRYPTION_KEY);

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY) throw Object.assign(new Error("BODY_TOO_LARGE"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw Object.assign(new Error("INVALID_JSON"), { status: 400 }); }
}

async function requireUser(req, res, permission) {
  const result = await authenticateRequest(req, AUTH_NODE_URL, permission);
  if (!result.ok) {
    send(res, result.status, { error: result.error });
    return null;
  }
  return result.user;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (req.method === "GET" && url.pathname === "/healthz") {
      return send(res, 200, {
        status: "ok",
        service: "izakhono-credit-readiness",
        persistence: "sqlite-with-aes-256-gcm-encrypted-profile-payloads",
        identity: "izakhono-auth-node"
      });
    }

    if (req.method === "POST" && url.pathname === "/v1/profiles") {
      const user = await requireUser(req, res, WRITE_PERMISSION);
      if (!user) return;
      const profile = createProfile(await readJson(req));
      const saved = store.create(user.id, profile);
      return send(res, 201, { id: saved.id, profile: saved.profile, createdAt: saved.createdAt });
    }

    const match = url.pathname.match(/^\/v1\/profiles\/([0-9a-f-]+)(?:\/assessment)?$/i);
    if (match && req.method === "GET" && !url.pathname.endsWith("/assessment")) {
      const user = await requireUser(req, res, READ_PERMISSION);
      if (!user) return;
      const saved = store.get(user.id, match[1]);
      if (!saved) return send(res, 404, { error: "Profile not found" });
      return send(res, 200, saved);
    }

    if (match && req.method === "POST" && url.pathname.endsWith("/assessment")) {
      const user = await requireUser(req, res, READ_PERMISSION);
      if (!user) return;
      const saved = store.get(user.id, match[1]);
      if (!saved) return send(res, 404, { error: "Profile not found" });
      const assessment = assessReadiness(saved.profile);
      if (!store.recordAssessment(user.id, match[1])) return send(res, 404, { error: "Profile not found" });
      return send(res, 200, { profileId: match[1], assessment });
    }

    if (match && req.method === "DELETE" && !url.pathname.endsWith("/assessment")) {
      const user = await requireUser(req, res, WRITE_PERMISSION);
      if (!user) return;
      if (!store.delete(user.id, match[1])) return send(res, 404, { error: "Profile not found" });
      return send(res, 200, { deleted: true });
    }

    return send(res, 404, { error: "Not found" });
  } catch (error) {
    const status = error?.status || 400;
    if (status === 413) return send(res, 413, { error: "Request body too large" });
    if (status === 400 && error?.message === "INVALID_JSON") return send(res, 400, { error: "Invalid JSON" });
    if (error?.message === "CREDIT_READINESS_AUDIT_CHAIN_INVALID") {
      return send(res, 503, { error: "Audit integrity check failed" });
    }
    if (error?.message === "businessName is required") return send(res, 400, { error: "businessName is required" });
    return send(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write("IZAKHONO Credit Readiness Engine listening on " + HOST + ":" + PORT + "\n");
});

function shutdown() {
  server.close(() => {
    store.close();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
