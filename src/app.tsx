import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { APP_URL } from './env';
import { getAppChoice } from './spotify/apps';
import { getAccessToken, handleCallback, hasRequiredScopes, loggedInClientId, logout } from './spotify/auth';
import { fetchProfile, NotRegisteredError, type Profile } from './spotify/library';
import { Avatar, IconLogout, IconMusic, ThemeToggle, ToastProvider } from './components/ui';
import { HomeScreen } from './screens/Home';
import { LobbyScreen } from './screens/Lobby';
import { AdminScreen } from './screens/Admin';

export type Route =
  | { name: 'home'; join?: string }
  | { name: 'lobby'; code: string; create: boolean }
  | { name: 'admin' }
  | { name: 'preview'; view: string };

export type Session =
  | { status: 'checking' }
  | { status: 'loggedOut'; error?: string }
  | { status: 'notRegistered'; error: string }
  | { status: 'ready'; profile: Profile };

const CREATE_KEY = 'sg.createCode';

function readRoute(): Route {
  const params = new URLSearchParams(location.search);
  if (params.has('admin')) return { name: 'admin' };
  if (import.meta.env.DEV && params.has('preview')) return { name: 'preview', view: params.get('preview') || 'lobby' };
  const code = params.get('lobby')?.toUpperCase();
  if (code && /^[A-Z0-9]{4,8}$/.test(code)) {
    let create = false;
    try {
      create = sessionStorage.getItem(CREATE_KEY) === code;
    } catch {
      /* ignore */
    }
    return { name: 'lobby', code, create };
  }
  return { name: 'home' };
}

export function navigate(path: string, replace = false) {
  const url = new URL(path, APP_URL).href;
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new Event('sg:navigate'));
}

export function openLobby(code: string, create: boolean) {
  try {
    if (create) sessionStorage.setItem(CREATE_KEY, code);
  } catch {
    /* ignore */
  }
  navigate(`?lobby=${code}`);
}

export function App() {
  const [route, setRoute] = useState<Route>(() => (location.pathname.endsWith('/callback') ? { name: 'home' } : readRoute()));
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [Preview, setPreview] = useState<null | ((p: { name: string }) => JSX.Element)>(null);

  useEffect(() => {
    // Dev-only design preview; this branch is removed from production builds.
    if (import.meta.env.DEV && route.name === 'preview' && !Preview) {
      void import('./dev/Preview').then((m) => setPreview(() => m.Preview));
    }
  }, [route]);

  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener('popstate', sync);
    window.addEventListener('sg:navigate', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('sg:navigate', sync);
    };
  }, []);

  const loadSession = useCallback(async () => {
    setSession({ status: 'checking' });
    const choice = getAppChoice();
    if (loggedInClientId() !== choice.clientId || !(await getAccessToken())) {
      setSession({ status: 'loggedOut' });
      return;
    }
    if (!hasRequiredScopes()) {
      setSession({
        status: 'loggedOut',
        error: 'The game needs one more Spotify permission (your top songs). Please connect Spotify again.',
      });
      return;
    }
    try {
      setSession({ status: 'ready', profile: await fetchProfile() });
    } catch (err) {
      if (err instanceof NotRegisteredError) setSession({ status: 'notRegistered', error: err.message });
      else setSession({ status: 'loggedOut', error: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    if (location.pathname.endsWith('/callback')) {
      handleCallback()
        .then((returnTo) => navigate(returnTo || './', true))
        .catch((err: Error) => {
          navigate('./', true);
          setSession({ status: 'loggedOut', error: err.message });
        })
        .finally(() => void loadSession());
    } else {
      void loadSession();
    }
  }, [loadSession]);

  const signOut = () => {
    logout();
    setSession({ status: 'loggedOut' });
  };

  return (
    <ToastProvider>
      <div class="flex min-h-screen flex-col bg-base-200">
        <header class="navbar sticky top-0 z-30 border-b border-base-300 bg-base-100/80 px-4 backdrop-blur">
          <div class="flex-1">
            <a
              href={APP_URL}
              class="btn btn-ghost gap-2 px-2 text-lg font-bold"
              onClick={(e) => {
                e.preventDefault();
                navigate('./');
              }}
            >
              <IconMusic class="size-6 text-primary" />
              Whose Song?
            </a>
          </div>
          <div class="flex items-center gap-1">
            {session.status === 'ready' && (
              <div class="dropdown dropdown-end">
                <div tabIndex={0} role="button" class="btn btn-ghost gap-2 px-2">
                  <Avatar name={session.profile.name} src={session.profile.avatar} size="size-7" />
                  <span class="hidden max-w-40 truncate sm:inline">{session.profile.name}</span>
                </div>
                <ul tabIndex={0} class="menu dropdown-content z-40 mt-2 w-52 rounded-box bg-base-100 p-2 shadow-lg">
                  <li>
                    <button onClick={signOut}>
                      <IconLogout class="size-4" /> Disconnect Spotify
                    </button>
                  </li>
                </ul>
              </div>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main class="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {route.name === 'preview' ? (
            Preview && <Preview name={route.view} />
          ) : session.status === 'checking' ? (
            <div class="flex justify-center py-24">
              <span class="loading loading-spinner loading-lg text-primary" />
            </div>
          ) : route.name === 'admin' ? (
            <AdminScreen />
          ) : route.name === 'lobby' && session.status === 'ready' ? (
            <LobbyScreen key={route.code} code={route.code} create={route.create} profile={session.profile} />
          ) : (
            <HomeScreen
              session={session}
              joinCode={route.name === 'lobby' ? route.code : undefined}
              onSessionChange={loadSession}
            />
          )}
        </main>

        <footer class="footer footer-center p-4 text-xs text-base-content/50">
          <p>Not affiliated with Spotify. Uses the Spotify Web API — every player plays on their own Spotify device.</p>
        </footer>
      </div>
    </ToastProvider>
  );
}
