import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const s = createServer();
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const gatewayPort = await freePort();
const identityPort = await freePort();
const studioPort = await freePort();
const identitySecret = randomBytes(32).toString('hex');
const clientKey = randomBytes(32).toString('hex');
let gatewayCalls = 0;
let receivedGatewayAuthorization = '';
let identityCalls = 0;
let receivedIdentityAuthorization = '';
let receivedIdentityCookie = '';
let identityProxyHeadersValid = false;
const gateway = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  gatewayCalls += 1;
  receivedGatewayAuthorization = req.headers.authorization || '';
  const parsed = JSON.parse(body);
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({
    id: 'studio-proxy-test',
    model: parsed.model,
    choices: [{ message: { role: 'assistant', content: 'gateway-ok' } }],
  }));
});
const identity = createServer(async (req, res) => {
  if (req.url === '/v1/auth/login') {
    identityProxyHeadersValid = req.headers.origin === 'http://127.0.0.1:' + studioPort &&
      req.headers['x-forwarded-host'] === '127.0.0.1:' + studioPort &&
      req.headers['x-forwarded-proto'] === 'http';
    res.writeHead(200, {
      'content-type': 'application/json',
      'set-cookie': 'iza_identity_session=valid-session; HttpOnly; SameSite=Strict; Path=/',
    });
    return res.end(JSON.stringify({ authenticated: true }));
  }
  if (req.url === '/v1/auth/logout') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'set-cookie': 'iza_identity_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
    });
    return res.end(JSON.stringify({ authenticated: false }));
  }
  identityCalls += 1;
  receivedIdentityAuthorization = req.headers.authorization || '';
  receivedIdentityCookie = req.headers.cookie || '';
  const active = receivedIdentityCookie === 'iza_identity_session=valid-session';
  res.writeHead(active ? 200 : 401, { 'content-type': 'application/json' });
  res.end(JSON.stringify(active ? {
    active: true,
    issuer: 'izakhono-identity',
    audience: 'izakhono-studio',
    user: { id: 'test-owner', login: 'owner@example.test', display_name: 'Test Owner' },
    permissions: ['access'],
    expires_at: Math.floor(Date.now() / 1000) + 300,
  } : { active: false }));
});
await Promise.all([
  new Promise(resolve => gateway.listen(gatewayPort, '127.0.0.1', resolve)),
  new Promise(resolve => identity.listen(identityPort, '127.0.0.1', resolve)),
]);

const child = spawn(process.execPath, ['server.mjs'], {
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(studioPort),
    IDENTITY_BASE_URL: 'http://127.0.0.1:' + identityPort,
    IDENTITY_STUDIO_CLIENT_SECRET: identitySecret,
    IZAKHONO_AI_GATEWAY_URL: 'http://127.0.0.1:' + gatewayPort,
    IZAKHONO_AI_GATEWAY_CLIENT_KEY: clientKey,
    IZAKHONO_STUDIO_AI_ALLOWED_ALIASES: 'studio-default',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stderr = '';
child.stderr.on('data', chunk => { stderr += chunk.toString(); });

async function waitForHealth() {
  for (let i = 0; i < 50; i += 1) {
    await sleep(100);
    try {
      const response = await fetch('http://127.0.0.1:' + studioPort + '/health');
      if (response.ok) return;
    } catch {}
  }
  throw new Error('Studio server did not become healthy: ' + stderr);
}
async function postChat({ cookie, origin, body } = {}) {
  return fetch('http://127.0.0.1:' + studioPort + '/api/ai/chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body || {
      model: 'studio-default',
      messages: [{ role: 'user', content: 'hello' }],
    }),
  });
}

try {
  await waitForHealth();
  const health = await (await fetch('http://127.0.0.1:' + studioPort + '/health')).json();
  assert(health.ai_proxy_enabled === true, 'health must report configured proxy');

  const origin = 'http://127.0.0.1:' + studioPort;
  let loginResponse = await fetch('http://127.0.0.1:' + studioPort + '/api/identity/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ login: 'owner@example.test', password: 'example-password' }),
  });
  assert(loginResponse.status === 200, 'same-origin login must proxy to Identity');
  assert(loginResponse.headers.get('set-cookie')?.includes('iza_identity_session=valid-session'), 'Identity session cookie must pass through');
  assert(identityProxyHeadersValid, 'proxy must preserve trusted browser origin and host context');

  let response = await fetch('http://127.0.0.1:' + studioPort + '/api/identity/session', {
    headers: { cookie: 'iza_identity_session=valid-session' },
  });
  const currentSession = await response.json();
  assert(response.status === 200 && currentSession.authenticated === true, 'Studio session endpoint must introspect Identity');

  let logoutResponse = await fetch('http://127.0.0.1:' + studioPort + '/api/identity/v1/auth/logout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, cookie: 'iza_identity_session=valid-session' },
    body: '{}',
  });
  assert(logoutResponse.status === 200 && logoutResponse.headers.get('set-cookie')?.includes('Max-Age=0'), 'logout must revoke and clear the session cookie');

  let response = await postChat({ origin: 'http://127.0.0.1:' + studioPort });
  assert(response.status === 401, 'missing identity session must be rejected');

  response = await postChat({
    cookie: 'iza_identity_session=valid-session',
    origin: 'https://attacker.invalid',
  });
  assert(response.status === 403, 'cross-origin request must be rejected');

  response = await postChat({
    cookie: 'iza_identity_session=invalid-session',
    origin: 'http://127.0.0.1:' + studioPort,
  });
  assert(response.status === 401, 'Identity must reject an inactive session');

  const cookie = 'iza_identity_session=valid-session';
  response = await postChat({
    cookie,
    origin,
    body: { model: 'unapproved-model', messages: [{ role: 'user', content: 'hello' }] },
  });
  assert(response.status === 403, 'unapproved model alias must be rejected');

  response = await postChat({ cookie, origin });
  const payload = await response.json();
  assert(response.status === 200, 'valid Identity-authenticated request must succeed');
  assert(payload.choices?.[0]?.message?.content === 'gateway-ok', 'gateway response must be returned');
  assert(receivedIdentityAuthorization === 'Bearer ' + identitySecret, 'Identity service credential must stay server-side');
  assert(receivedIdentityCookie === cookie, 'opaque Identity cookie must be introspected server-side');
  assert(receivedGatewayAuthorization === 'Bearer ' + clientKey, 'Gateway client key must be sent server-side');
  assert(gatewayCalls === 1, 'exactly one upstream AI call expected');

  // The authenticated disallowed-model request above also consumes one rate-limit slot.
  for (let i = 1; i < 19; i += 1) {
    response = await postChat({ cookie, origin });
    assert(response.status === 200, 'request ' + (i + 1) + ' within rate limit should succeed');
  }
  response = await postChat({ cookie, origin });
  assert(response.status === 429, '21st request must be rate limited');
  console.log('IZAKHONO STUDIO AI PROXY IDENTITY SELF TEST: PASS');
} finally {
  child.kill('SIGTERM');
  gateway.close();
  identity.close();
  await sleep(150);
}
