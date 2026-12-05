import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const s = createServer();
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}
function sessionCookie(secret, subject = 'test-owner') {
  const payload = Buffer.from(JSON.stringify({
    aud: 'izakhono-studio',
    sub: subject,
    exp: Math.floor(Date.now() / 1000) + 300,
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return 'iza_studio_session=' + payload + '.' + signature;
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const gatewayPort = await freePort();
const studioPort = await freePort();
const secret = randomBytes(32).toString('hex');
const clientKey = randomBytes(32).toString('hex');
let gatewayCalls = 0;
let receivedAuthorization = '';
const gateway = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  gatewayCalls += 1;
  receivedAuthorization = req.headers.authorization || '';
  const parsed = JSON.parse(body);
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({
    id: 'studio-proxy-test',
    model: parsed.model,
    choices: [{ message: { role: 'assistant', content: 'gateway-ok' } }],
  }));
});
await new Promise(resolve => gateway.listen(gatewayPort, '127.0.0.1', resolve));

const child = spawn(process.execPath, ['server.mjs'], {
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(studioPort),
    IZAKHONO_STUDIO_AI_SESSION_SECRET: secret,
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

  let response = await postChat();
  assert(response.status === 401, 'missing session must be rejected');

  response = await postChat({
    cookie: sessionCookie(secret),
    origin: 'https://attacker.invalid',
  });
  assert(response.status === 403, 'cross-origin request must be rejected');

  response = await postChat({
    cookie: sessionCookie(secret),
    body: { model: 'unapproved-model', messages: [{ role: 'user', content: 'hello' }] },
  });
  assert(response.status === 403, 'unapproved model alias must be rejected');

  const cookie = sessionCookie(secret);
  const origin = 'http://127.0.0.1:' + studioPort;
  response = await postChat({ cookie, origin });
  const payload = await response.json();
  assert(response.status === 200, 'valid authenticated request must succeed');
  assert(payload.choices?.[0]?.message?.content === 'gateway-ok', 'gateway response must be returned');
  assert(receivedAuthorization === 'Bearer ' + clientKey, 'gateway client key must be sent server-side');
  assert(gatewayCalls === 1, 'exactly one upstream call expected');

  // The authenticated disallowed-model request above also consumes one rate-limit slot.
  for (let i = 1; i < 19; i += 1) {
    response = await postChat({ cookie, origin });
    assert(response.status === 200, 'request ' + (i + 1) + ' within rate limit should succeed');
  }
  response = await postChat({ cookie, origin });
  assert(response.status === 429, '21st request must be rate limited');
  console.log('IZAKHONO STUDIO AI PROXY SELF TEST: PASS');
} finally {
  child.kill('SIGTERM');
  gateway.close();
  await sleep(150);
}
