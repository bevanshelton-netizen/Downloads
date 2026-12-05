import { createServer } from "node:http";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const scrypt = promisify(scryptCallback);
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8860);
const DB_PATH = resolve(process.env.IZAKHONO_IDENTITY_DB || "./data/identity.sqlite");
const ADMIN_KEY = process.env.IZAKHONO_IDENTITY_ADMIN_KEY || "";
const STUDIO_CLIENT_SECRET = process.env.IDENTITY_STUDIO_CLIENT_SECRET || "";
const PUBLIC_ORIGIN = process.env.IDENTITY_PUBLIC_ORIGIN || "";
const COOKIE_NAME = "iza_identity_session";
const SECURE_COOKIE = process.env.IDENTITY_COOKIE_SECURE !== "false";
const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 30 * 60;
const MAX_BODY = 16 * 1024;

if (ADMIN_KEY.length < 32) throw new Error("IZAKHONO_IDENTITY_ADMIN_KEY must be at least 32 characters");
if (STUDIO_CLIENT_SECRET.length < 32) throw new Error("IDENTITY_STUDIO_CLIENT_SECRET must be at least 32 characters");
if (!PUBLIC_ORIGIN) throw new Error("IDENTITY_PUBLIC_ORIGIN is required");
const originUrl = new URL(PUBLIC_ORIGIN);
if (!["https:", "http:"].includes(originUrl.protocol)) throw new Error("IDENTITY_PUBLIC_ORIGIN must be HTTP(S)");
if (originUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(originUrl.hostname)) {
  throw new Error("IDENTITY_PUBLIC_ORIGIN must use HTTPS outside localhost");
}

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    login TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_grants (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    audience TEXT NOT NULL,
    permission TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
    PRIMARY KEY(user_id,audience,permission)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    audience TEXT NOT NULL,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id,revoked_at);
  CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    occurred_at INTEGER NOT NULL,
    actor TEXT NOT NULL,
    subject TEXT,
    action TEXT NOT NULL,
    outcome TEXT NOT NULL,
    source TEXT
  );
`);

const DUMMY_PASSWORD_HASH = await passwordHash(randomBytes(32).toString("hex"));
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const attempts = new Map();
const now = () => Math.floor(Date.now() / 1000);
const sha256 = value => createHash("sha256").update(value).digest("hex");
function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
function audit(actor, subject, action, outcome, source) {
  db.prepare("INSERT INTO audit_events(id,occurred_at,actor,subject,action,outcome,source) VALUES(?,?,?,?,?,?,?)")
    .run(randomUUID(), now(), actor, subject || null, action, outcome, String(source || "").slice(0, 160) || null);
}
function json(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    "pragma": "no-cache",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    ...headers,
  });
  res.end(payload);
}
async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error("BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  if (!chunks.length) throw new Error("EMPTY_BODY");
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function requireOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || origin !== PUBLIC_ORIGIN) return false;
  const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const forwardedProto = String(req.headers["x-forwarded-proto"] || originUrl.protocol.slice(0, -1)).split(",")[0].trim();
  return forwardedHost === originUrl.host && forwardedProto === originUrl.protocol.slice(0, -1);
}
function adminAllowed(req) {
  return safeEqual(req.headers["x-izakhono-identity-admin"], ADMIN_KEY);
}
function studioAllowed(req) {
  const auth = String(req.headers.authorization || "");
  return auth.startsWith("Bearer ") && safeEqual(auth.slice(7), STUDIO_CLIENT_SECRET);
}
function cookieValue(req) {
  const entry = String(req.headers.cookie || "").split(";").map(v => v.trim())
    .find(v => v.startsWith(COOKIE_NAME + "="));
  return entry ? entry.slice(COOKIE_NAME.length + 1) : "";
}
function cookieHeader(token, maxAge) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE_COOKIE ? "; Secure" : ""}`;
}
async function passwordHash(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", "32768", "8", "1", salt.toString("base64url"), Buffer.from(derived).toString("base64url")].join("$");
}
async function passwordVerify(password, encoded) {
  const parts = String(encoded).split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "32768" || parts[2] !== "8" || parts[3] !== "1") return false;
  try {
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    const actual = Buffer.from(await scrypt(password, salt, expected.length, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}
function loginKey(req, login) { return sha256(String(req.socket.remoteAddress || "unknown") + "|" + login); }
function rateAllowed(key) {
  const t = Date.now();
  const row = attempts.get(key);
  if (!row || row.until <= t) {
    attempts.set(key, { count: 1, until: t + 15 * 60 * 1000 });
    return true;
  }
  if (row.count >= 5) return false;
  row.count += 1;
  return true;
}
function activeSession(token, audience) {
  if (!token || token.length > 128) return null;
  const row = db.prepare(`
    SELECT s.*,u.login,u.display_name,u.status
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.revoked_at IS NULL
  `).get(sha256(token));
  const t = now();
  if (!row || row.status !== "active" || row.audience !== audience ||
      row.expires_at <= t || row.last_seen_at + IDLE_SECONDS <= t) return null;
  const grant = db.prepare("SELECT 1 AS ok FROM app_grants WHERE user_id=? AND audience=? AND permission='access' AND status='active'")
    .get(row.user_id, audience);
  if (!grant) return null;
  db.prepare("UPDATE sessions SET last_seen_at=? WHERE token_hash=?").run(t, sha256(token));
  return row;
}
function source(req) { return String(req.socket.remoteAddress || "unknown"); }

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", PUBLIC_ORIGIN);

    if (req.method === "GET" && url.pathname === "/health") {
      return json(res, 200, { ok: true, service: "izakhono-identity", version: "0.1.0", database: "connected" });
    }

    if (req.method === "POST" && url.pathname === "/v1/admin/users") {
      if (!adminAllowed(req)) return json(res, 401, { error: "ADMIN_AUTH_REQUIRED" });
      let input;
      try { input = await readJson(req); } catch { return json(res, 400, { error: "INVALID_REQUEST" }); }
      const login = typeof input.login === "string" ? input.login.trim().toLowerCase() : "";
      const displayName = typeof input.display_name === "string" ? input.display_name.trim() : "";
      const password = typeof input.temporary_password === "string" ? input.temporary_password : "";
      if (!/^[a-z0-9][a-z0-9._+-]{2,119}@[a-z0-9.-]+\.[a-z]{2,}$/i.test(login) ||
          displayName.length < 1 || displayName.length > 120 || password.length < 12 || password.length > 128) {
        return json(res, 400, { error: "INVALID_USER_FIELDS" });
      }
      if (db.prepare("SELECT 1 FROM users WHERE login=?").get(login)) return json(res, 409, { error: "LOGIN_ALREADY_EXISTS" });
      const id = randomUUID();
      const encoded = await passwordHash(password);
      const t = now();
      transaction(() => {
        db.prepare("INSERT INTO users(id,login,display_name,password_hash,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
          .run(id, login, displayName, encoded, "active", t, t);
        db.prepare("INSERT INTO app_grants(user_id,audience,permission,status) VALUES(?,?,?,?)")
          .run(id, "izakhono-studio", "access", "active");
        audit("operator", id, "user.provision", "success", source(req));
      });
      return json(res, 201, { id, login, display_name: displayName, status: "active", audience: "izakhono-studio" });
    }

    if (req.method === "POST" && url.pathname === "/v1/auth/login") {
      if (!requireOrigin(req)) return json(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
      let input;
      try { input = await readJson(req); } catch { return json(res, 400, { error: "INVALID_REQUEST" }); }
      const login = typeof input.login === "string" ? input.login.trim().toLowerCase() : "";
      const password = typeof input.password === "string" ? input.password : "";
      const key = loginKey(req, login);
      if (!rateAllowed(key)) return json(res, 429, { error: "LOGIN_TEMPORARILY_BLOCKED" }, { "retry-after": "900" });
      const user = db.prepare("SELECT * FROM users WHERE login=?").get(login);
      const passwordOk = await passwordVerify(password, user?.password_hash || DUMMY_PASSWORD_HASH);
      const valid = Boolean(user && user.status === "active" && passwordOk);
      if (!valid) {
        audit("anonymous", user?.id || null, "auth.login", "denied", source(req));
        return json(res, 401, { error: "INVALID_CREDENTIALS" });
      }
      const token = randomBytes(32).toString("base64url");
      const t = now();
      const expires = t + SESSION_SECONDS;
      db.prepare("INSERT INTO sessions(token_hash,user_id,audience,issued_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?)")
        .run(sha256(token), user.id, "izakhono-studio", t, expires, t);
      audit(user.id, user.id, "auth.login", "success", source(req));
      return json(res, 200, { authenticated: true, user: { id: user.id, login: user.login, display_name: user.display_name }, expires_at: expires }, {
        "set-cookie": cookieHeader(token, SESSION_SECONDS),
      });
    }

    if (req.method === "POST" && url.pathname === "/v1/sessions/introspect") {
      if (!studioAllowed(req)) return json(res, 401, { error: "SERVICE_AUTH_REQUIRED" });
      const session = activeSession(cookieValue(req), "izakhono-studio");
      if (!session) return json(res, 401, { active: false });
      return json(res, 200, {
        active: true,
        issuer: "izakhono-identity",
        audience: "izakhono-studio",
        user: { id: session.user_id, login: session.login, display_name: session.display_name },
        permissions: ["access"],
        expires_at: session.expires_at,
      });
    }

    if (req.method === "POST" && url.pathname === "/v1/auth/logout") {
      if (!requireOrigin(req)) return json(res, 403, { error: "ORIGIN_NOT_ALLOWED" });
      const token = cookieValue(req);
      if (token) {
        db.prepare("UPDATE sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").run(now(), sha256(token));
        audit("session", null, "auth.logout", "success", source(req));
      }
      return json(res, 200, { authenticated: false }, { "set-cookie": cookieHeader("", 0) });
    }

    if (req.method === "POST" && url.pathname === "/v1/admin/users/disable") {
      if (!adminAllowed(req)) return json(res, 401, { error: "ADMIN_AUTH_REQUIRED" });
      let input;
      try { input = await readJson(req); } catch { return json(res, 400, { error: "INVALID_REQUEST" }); }
      if (typeof input.user_id !== "string" || !input.user_id) return json(res, 400, { error: "INVALID_USER_ID" });
      const changed = transaction(() => {
        const result = db.prepare("UPDATE users SET status='disabled',updated_at=? WHERE id=?").run(now(), input.user_id);
        db.prepare("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").run(now(), input.user_id);
        db.prepare("UPDATE app_grants SET status='revoked' WHERE user_id=?").run(input.user_id);
        audit("operator", input.user_id, "user.disable", Number(result.changes) ? "success" : "not_found", source(req));
        return Number(result.changes);
      });
      return changed ? json(res, 200, { disabled: true, sessions_revoked: true }) : json(res, 404, { error: "USER_NOT_FOUND" });
    }

    return json(res, 404, { error: "NOT_FOUND" });
  } catch {
    return json(res, 500, { error: "INTERNAL_ERROR" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`IZAKHONO Identity listening on http://${HOST}:${PORT}`);
});
