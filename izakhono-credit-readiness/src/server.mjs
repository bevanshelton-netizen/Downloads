import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createProfile, assessReadiness } from "./engine.mjs";

const PORT = Number(process.env.PORT || 8791);
const MAX_BODY = 256 * 1024;
const profiles = new Map();

function send(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY) throw new Error("Request body too large");
  }
  return JSON.parse(body || "{}");
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/healthz") {
    return send(res, 200, { status: "ok", service: "izakhono-credit-readiness", persistence: "in-memory-alpha" });
  }
  if (req.method === "POST" && url.pathname === "/v1/profiles") {
    try {
      const profile = createProfile(await readJson(req));
      const id = randomUUID();
      profiles.set(id, profile);
      return send(res, 201, { id, profile });
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  const match = url.pathname.match(/^\/v1\/profiles\/([0-9a-f-]+)\/assessment$/i);
  if (req.method === "POST" && match) {
    const profile = profiles.get(match[1]);
    if (!profile) return send(res, 404, { error: "Profile not found" });
    try { return send(res, 200, { profileId: match[1], assessment: assessReadiness(profile) }); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  return send(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => process.stdout.write(`credit-readiness listening on ${PORT}\n`));