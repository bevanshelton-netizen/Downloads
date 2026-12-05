import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
function assert(value, message) { if (!value) throw new Error(message); }

const dir = await mkdtemp(join(tmpdir(), "iza-identity-"));
const port = await freePort();
const origin = "http://127.0.0.1:" + port;
const adminKey = randomBytes(32).toString("hex");
const clientSecret = randomBytes(32).toString("hex");
const child = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    IZAKHONO_IDENTITY_DB: join(dir, "identity.sqlite"),
    IZAKHONO_IDENTITY_ADMIN_KEY: adminKey,
    IDENTITY_STUDIO_CLIENT_SECRET: clientSecret,
    IDENTITY_PUBLIC_ORIGIN: origin,
    IDENTITY_COOKIE_SECURE: "false",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", chunk => { stderr += chunk.toString(); });
async function waitHealth() {
  for (let i = 0; i < 80; i += 1) {
    await sleep(100);
    try {
      const r = await fetch(origin + "/health");
      if (r.ok) return;
    } catch {}
  }
  throw new Error("Identity did not start: " + stderr);
}
async function post(path, body, headers = {}) {
  return fetch(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body || {}),
  });
}
try {
  await waitHealth();
  let response = await post("/v1/admin/users", {
    login: "owner@example.test",
    display_name: "Test Owner",
    temporary_password: "A-Long-Test-Password-2026!",
  }, { "x-izakhono-identity-admin": adminKey });
  assert(response.status === 201, "operator should provision user");
  const user = await response.json();

  response = await post("/v1/auth/login", {
    login: "owner@example.test",
    password: "A-Long-Test-Password-2026!",
  }, { origin });
  assert(response.status === 200, "valid credentials should authenticate");
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert(cookie?.startsWith("iza_identity_session="), "login must set HttpOnly session cookie");

  response = await post("/v1/sessions/introspect", {}, {
    authorization: "Bearer " + clientSecret,
    cookie,
  });
  const principal = await response.json();
  assert(response.status === 200 && principal.active === true, "Studio should introspect active session");
  assert(principal.user.id === user.id && principal.audience === "izakhono-studio", "principal and audience must be scoped");

  response = await post("/v1/auth/logout", {}, { origin, cookie });
  assert(response.status === 200, "logout should succeed");

  response = await post("/v1/sessions/introspect", {}, {
    authorization: "Bearer " + clientSecret,
    cookie,
  });
  assert(response.status === 401, "revoked session must fail introspection");

  response = await post("/v1/auth/login", {
    login: "owner@example.test",
    password: "A-Long-Test-Password-2026!",
  }, { origin: "https://attacker.invalid" });
  assert(response.status === 403, "cross-origin login must be rejected");

  response = await post("/v1/admin/users/disable", { user_id: user.id }, {
    "x-izakhono-identity-admin": adminKey,
  });
  assert(response.status === 200, "operator should disable user");

  response = await post("/v1/auth/login", {
    login: "owner@example.test",
    password: "A-Long-Test-Password-2026!",
  }, { origin });
  assert(response.status === 401, "disabled user must not authenticate");
  console.log("IZAKHONO IDENTITY SECURITY SELF-TEST: PASS");
} finally {
  child.kill("SIGTERM");
  await sleep(200);
  await rm(dir, { recursive: true, force: true });
}
