import { REDIRECT_URI } from '../env';
import { load, randomString, save } from '../storage';

const SCOPES = [
  'user-library-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-top-read',
];

interface Tokens {
  clientId: string;
  access: string;
  refresh: string;
  expiresAt: number;
  /** Scopes granted by Spotify (space separated). */
  scope?: string;
}

interface PendingLogin {
  clientId: string;
  verifier: string;
  state: string;
  returnTo: string;
}

const TOKENS_KEY = 'sg.tokens';
const PENDING_KEY = 'sg.pkce';

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export async function beginLogin(clientId: string, returnTo: string) {
  const verifier = randomString(96);
  const state = randomString(24);
  save(PENDING_KEY, { clientId, verifier, state, returnTo } satisfies PendingLogin);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES.join(' '),
    redirect_uri: REDIRECT_URI,
    state,
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  });
  location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

async function tokenRequest(body: Record<string, string>): Promise<Tokens & { raw: Record<string, unknown> }> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof data.access_token !== 'string') {
    console.warn('Spotify token request failed', res.status, data.error_description ?? data.error);
    throw new Error('Spotify login failed. Try again.');
  }
  return {
    clientId: body.client_id,
    access: data.access_token,
    refresh: typeof data.refresh_token === 'string' ? data.refresh_token : (body.refresh_token ?? ''),
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    scope: typeof data.scope === 'string' ? data.scope : body.scope,
    raw: data,
  };
}

/** Completes the PKCE flow on /callback. Returns where to go next. */
export async function handleCallback(): Promise<string> {
  const params = new URLSearchParams(location.search);
  const pending = load<PendingLogin>(PENDING_KEY);
  save(PENDING_KEY, null);
  const error = params.get('error');
  if (error) {
    if (error !== 'access_denied') console.warn('Spotify login failed', error);
    throw new Error(error === 'access_denied' ? 'Spotify login was cancelled.' : 'Spotify login failed. Try again.');
  }
  const code = params.get('code');
  if (!pending || !code || params.get('state') !== pending.state) {
    throw new Error('Login expired or was started in another tab. Please try again.');
  }
  const t = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: pending.clientId,
    code_verifier: pending.verifier,
  });
  save(TOKENS_KEY, { clientId: t.clientId, access: t.access, refresh: t.refresh, expiresAt: t.expiresAt, scope: t.scope } satisfies Tokens);
  return pending.returnTo;
}

let refreshing: Promise<string | null> | null = null;

/** Returns a valid access token (refreshing if necessary) or null when logged out. */
export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  const t = load<Tokens>(TOKENS_KEY);
  if (!t) return null;
  if (!forceRefresh && t.expiresAt - 60_000 > Date.now()) return t.access;
  if (!t.refresh) return null;
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.clientId })
    .then((n) => {
      save(TOKENS_KEY, {
        clientId: n.clientId,
        access: n.access,
        refresh: n.refresh,
        expiresAt: n.expiresAt,
        scope: n.scope ?? t.scope,
      } satisfies Tokens);
      return n.access;
    })
    .catch(() => {
      save(TOKENS_KEY, null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export function loggedInClientId(): string | null {
  return load<Tokens>(TOKENS_KEY)?.clientId ?? null;
}

/** False when the stored login is missing a permission the app needs now (e.g. after adding top tracks). */
export function hasRequiredScopes(): boolean {
  const granted = new Set((load<Tokens>(TOKENS_KEY)?.scope ?? '').split(' '));
  return SCOPES.every((s) => granted.has(s));
}

export function logout() {
  save(TOKENS_KEY, null);
}
