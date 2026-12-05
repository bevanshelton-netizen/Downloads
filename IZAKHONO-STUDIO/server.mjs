import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, 'dist');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3000);
const CHECKOUT_ENABLED = String(process.env.CHECKOUT_ENABLED || 'false').toLowerCase() === 'true';
const REGISTRATION_ENABLED = String(process.env.REGISTRATION_ENABLED || 'false').toLowerCase() === 'true';
const IDENTITY_BASE_URL = process.env.IDENTITY_BASE_URL || '';
const IDENTITY_STUDIO_CLIENT_SECRET = process.env.IDENTITY_STUDIO_CLIENT_SECRET || '';
const AI_GATEWAY_URL = process.env.IZAKHONO_AI_GATEWAY_URL || '';
const AI_GATEWAY_CLIENT_KEY = process.env.IZAKHONO_AI_GATEWAY_CLIENT_KEY || '';
const AI_ALLOWED_ALIASES = new Set((process.env.IZAKHONO_STUDIO_AI_ALLOWED_ALIASES || 'studio-default').split(',').map(x => x.trim()).filter(Boolean));
const AI_RATE_LIMIT = new Map();

function aiProxyConfigured() {
  return IDENTITY_STUDIO_CLIENT_SECRET.length >= 32 && validIdentityUrl(IDENTITY_BASE_URL) && Boolean(AI_GATEWAY_URL) && Boolean(AI_GATEWAY_CLIENT_KEY);
}

function validIdentityUrl(value) {
  try {
    const u = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname.toLowerCase());
    return (u.protocol === 'https:' || (u.protocol === 'http:' && local)) &&
      !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}

async function studioSession(req) {
  const cookie = String(req.headers.cookie || '').split(';').map(x => x.trim())
    .find(x => x.startsWith('iza_identity_session='));
  if (!cookie) return null;
  const token = cookie.slice('iza_identity_session='.length);
  if (!token || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const base = IDENTITY_BASE_URL.replace(/\/$/, '');
    const response = await fetch(base + '/v1/sessions/introspect', {
      method: 'POST',
      headers: {
        'authorization': 'Bearer ' + IDENTITY_STUDIO_CLIENT_SECRET,
        'cookie': 'iza_identity_session=' + token,
        'accept': 'application/json',
      },
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
    if (!response.ok) return null;
    const principal = await response.json();
    if (principal?.active !== true || principal?.issuer !== 'izakhono-identity' ||
        principal?.audience !== 'izakhono-studio' ||
        typeof principal?.user?.id !== 'string' || !principal.user.id ||
        !Array.isArray(principal.permissions) || !principal.permissions.includes('access')) return null;
    return { sub: principal.user.id, user: principal.user, permissions: principal.permissions };
  } catch { return null; }
}

function aiRateAllowed(subject) {
  const now = Date.now();
  const current = AI_RATE_LIMIT.get(subject);
  if (!current || current.until <= now) {
    if (AI_RATE_LIMIT.size > 5000) {
      for (const [key, value] of AI_RATE_LIMIT) if (value.until <= now) AI_RATE_LIMIT.delete(key);
    }
    AI_RATE_LIMIT.set(subject, { count: 1, until: now + 60000 });
    return true;
  }
  if (current.count >= 20) return false;
  current.count += 1;
  return true;
}

function validGatewayUrl(value) {
  try {
    const u = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname.toLowerCase());
    return (u.protocol === 'https:' || (u.protocol === 'http:' && local)) &&
      !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}

async function readRequestJson(req, maxBytes = 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  if (!chunks.length) throw new Error('EMPTY_BODY');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function send(res, status, body, type = 'text/plain; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': type,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
    ...extraHeaders,
  });
  res.end(body);
}

async function serveFile(res, filePath) {
  const info = await stat(filePath);
  if (!info.isFile()) throw new Error('not-file');
  const body = await readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
  send(res, 200, body, contentTypes[ext] || 'application/octet-stream', { 'cache-control': cache });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/api/identity/session') {
      if (!validIdentityUrl(IDENTITY_BASE_URL)) return send(res, 503, JSON.stringify({ error: 'IDENTITY_NOT_CONFIGURED' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      const session = await studioSession(req);
      if (!session) return send(res, 401, JSON.stringify({ authenticated: false }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      return send(res, 200, JSON.stringify({ authenticated: true, user: session.user, permissions: session.permissions }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
    }

    if (req.method === 'POST' && ['/api/identity/v1/auth/login', '/api/identity/v1/auth/logout'].includes(url.pathname)) {
      if (!validIdentityUrl(IDENTITY_BASE_URL)) return send(res, 503, JSON.stringify({ error: 'IDENTITY_NOT_CONFIGURED' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      const origin = req.headers.origin;
      const forwardedProto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
      if (!origin || origin !== forwardedProto + '://' + req.headers.host) {
        return send(res, 403, JSON.stringify({ error: 'ORIGIN_NOT_ALLOWED' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      }
      let input;
      try { input = await readRequestJson(req, 16 * 1024); }
      catch { return send(res, 400, JSON.stringify({ error: 'INVALID_REQUEST' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' }); }
      const targetPath = url.pathname.endsWith('/login') ? '/v1/auth/login' : '/v1/auth/logout';
      try {
        const upstream = await fetch(IDENTITY_BASE_URL.replace(/\\/$/, '') + targetPath, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'origin': origin,
            'x-forwarded-host': req.headers.host,
            'x-forwarded-proto': forwardedProto,
            ...(req.headers.cookie ? { 'cookie': req.headers.cookie } : {}),
          },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        });
        const body = await upstream.text();
        const setCookie = upstream.headers.get('set-cookie');
        return send(res, upstream.status, body, 'application/json; charset=utf-8', {
          'cache-control': 'no-store',
          ...(setCookie ? { 'set-cookie': setCookie } : {}),
        });
      } catch {
        return send(res, 502, JSON.stringify({ error: 'IDENTITY_UNAVAILABLE' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/ai/chat') {
      if (!aiProxyConfigured() || !validGatewayUrl(AI_GATEWAY_URL)) {
        return send(res, 503, JSON.stringify({ error: 'AI_PROXY_NOT_CONFIGURED' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      }
      const origin = req.headers.origin;
      if (!origin) return send(res, 403, JSON.stringify({ error: 'ORIGIN_NOT_ALLOWED' }), 'application/json; charset=utf-8');
      const forwardedProto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
      if (origin !== forwardedProto + '://' + req.headers.host) return send(res, 403, JSON.stringify({ error: 'ORIGIN_NOT_ALLOWED' }), 'application/json; charset=utf-8');
      const session = await studioSession(req);
      if (!session) return send(res, 401, JSON.stringify({ error: 'AUTHENTICATION_REQUIRED' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      if (!aiRateAllowed(session.sub)) return send(res, 429, JSON.stringify({ error: 'STUDIO_AI_RATE_LIMIT' }), 'application/json; charset=utf-8', { 'retry-after': '60' });

      let input;
      try { input = await readRequestJson(req); }
      catch (error) {
        const status = error.message === 'BODY_TOO_LARGE' ? 413 : 400;
        return send(res, status, JSON.stringify({ error: error.message === 'BODY_TOO_LARGE' ? 'REQUEST_TOO_LARGE' : 'INVALID_JSON' }), 'application/json; charset=utf-8');
      }
      const model = typeof input?.model === 'string' ? input.model : '';
      if (!AI_ALLOWED_ALIASES.has(model)) return send(res, 403, JSON.stringify({ error: 'MODEL_NOT_ALLOWED' }), 'application/json; charset=utf-8');
      if (!Array.isArray(input.messages) || input.messages.length < 1 || input.messages.length > 100) {
        return send(res, 400, JSON.stringify({ error: 'INVALID_MESSAGES' }), 'application/json; charset=utf-8');
      }
      let chars = 0;
      const messages = [];
      for (const message of input.messages) {
        if (!message || !['system', 'developer', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string') {
          return send(res, 400, JSON.stringify({ error: 'INVALID_MESSAGES' }), 'application/json; charset=utf-8');
        }
        chars += message.content.length;
        if (chars > 120000) return send(res, 413, JSON.stringify({ error: 'INPUT_TOO_LARGE' }), 'application/json; charset=utf-8');
        messages.push({ role: message.role, content: message.content });
      }
      const payload = { model, messages };
      if (Number.isInteger(input.max_tokens) && input.max_tokens > 0 && input.max_tokens <= 4096) payload.max_tokens = input.max_tokens;
      if (typeof input.temperature === 'number' && Number.isFinite(input.temperature) && input.temperature >= 0 && input.temperature <= 2) payload.temperature = input.temperature;

      try {
        const base = AI_GATEWAY_URL.replace(/\/$/, '');
        const upstream = await fetch(base + '/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + AI_GATEWAY_CLIENT_KEY, 'accept': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(65000),
        });
        const responseText = await upstream.text();
        if (responseText.length > 2 * 1024 * 1024) return send(res, 502, JSON.stringify({ error: 'AI_GATEWAY_RESPONSE_TOO_LARGE' }), 'application/json; charset=utf-8');
        return send(res, upstream.status, responseText, 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      } catch {
        return send(res, 502, JSON.stringify({ error: 'AI_GATEWAY_UNAVAILABLE' }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
      }
    }

    if (url.pathname === '/health') {
      return send(res, 200, JSON.stringify({
        ok: true,
        service: 'izakhono-creative-suite',
        version: '0.6.0',
        runtime: process.env.IZAKHONO_RUNTIME_MODE || 'portable',
        registration_enabled: REGISTRATION_ENABLED,
        checkout_enabled: CHECKOUT_ENABLED,
        ai_proxy_enabled: aiProxyConfigured(),
        pricing_reference_usd: { creative: 5, gamer: 15 },
        billing_mode: '30-day-renewable-until-recurring-verified',
        recurring_billing_verified: false,
      }), 'application/json; charset=utf-8', { 'cache-control': 'no-store' });
    }

    const decoded = decodeURIComponent(url.pathname);
    const relative = decoded.replace(/^\/+/, '');
    const candidate = path.resolve(DIST, relative || 'index.html');
    const root = path.resolve(DIST);

    if (!candidate.startsWith(root + path.sep) && candidate !== root) {
      return send(res, 400, 'Bad request');
    }

    try {
      await serveFile(res, candidate);
      return;
    } catch {
      await serveFile(res, path.join(DIST, 'index.html'));
    }
  } catch {
    send(res, 500, 'Internal server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`IZAKHONO Creative Suite serving on http://${HOST}:${PORT}`);
});
