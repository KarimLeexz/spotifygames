import { Registry } from './registry';
import { Lobby } from './lobby';

export { Lobby, Registry };

const CODE_RE = /^[A-Z0-9]{4,8}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function allowedOrigin(env: Env, origin: string | null): string | null {
  if (!origin) return null;
  const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  return list.includes(origin) ? origin : null;
}

function cors(env: Env, request: Request): Record<string, string> {
  const origin = allowedOrigin(env, request.headers.get('Origin'));
  return origin
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      }
    : { Vary: 'Origin' };
}

function json(env: Env, request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors(env, request) },
  });
}

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

async function isAdmin(env: Env, request: Request): Promise<boolean> {
  const expected = env.ADMIN_PASSWORD;
  if (!expected) return false;
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, request) });

    // ── Lobby websocket ──
    const ws = path.match(/^\/ws\/([A-Za-z0-9]+)$/);
    if (ws) {
      const code = ws[1].toUpperCase();
      if (!CODE_RE.test(code)) return new Response('Bad lobby code', { status: 400 });
      if (!allowedOrigin(env, request.headers.get('Origin'))) return new Response('Origin not allowed', { status: 403 });
      const stub = env.LOBBY.get(env.LOBBY.idFromName(code));
      return stub.fetch(request);
    }

    if (path === '/api/health') return json(env, request, { ok: true });

    const registry = env.REGISTRY.get(env.REGISTRY.idFromName('main'));

    // ── Access requests (public) ──
    if (path === '/api/access/request' && request.method === 'POST') {
      const body = await readJson(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
      const email = typeof body.email === 'string' ? body.email.trim().slice(0, 254) : '';
      if (!name || !EMAIL_RE.test(email)) return json(env, request, { error: 'Please enter a name and a valid e-mail.' }, 400);
      const res = await registry.request(name, email);
      return json(env, request, res, 'error' in res ? 409 : 200);
    }
    if (path === '/api/access/status' && request.method === 'GET') {
      const token = url.searchParams.get('token') ?? '';
      if (!/^[0-9a-f]{48}$/.test(token)) return json(env, request, { status: 'unknown' });
      return json(env, request, await registry.status(token));
    }

    // ── Admin ──
    if (path.startsWith('/api/admin/') && request.method === 'POST') {
      if (!(await isAdmin(env, request))) return json(env, request, { error: 'Wrong password' }, 401);
      const body = await readJson(request);
      const id = typeof body.id === 'string' ? body.id : '';
      const appIndex = Number(body.appIndex);
      switch (path) {
        case '/api/admin/list':
          return json(env, request, await registry.list());
        case '/api/admin/done':
          return json(env, request, { ok: await registry.markDone(id) });
        case '/api/admin/remove':
          return json(env, request, { ok: await registry.remove(id) });
        case '/api/admin/move':
          return json(env, request, { ok: await registry.move(id, appIndex) });
        case '/api/admin/add': {
          const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
          if (!name) return json(env, request, { error: 'Name required' }, 400);
          return json(env, request, { ok: await registry.add(name, appIndex) });
        }
      }
    }

    return json(env, request, { error: 'Not found' }, 404);
  },
} satisfies ExportedHandler<Env>;
