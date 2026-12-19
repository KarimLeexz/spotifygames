import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { APP_URL } from './env';
import { getAppChoice } from './spotify/apps';
import { getAccessToken, handleCallback, hasRequiredScopes, loggedInClientId, logout } from './spotify/auth';
import { fetchProfile, NotRegisteredError, type Profile } from './spotify/library';
import { SpotifyError } from './spotify/api';
import { Avatar, IconLogout, PlayerOrderContext, AppearancePicker, ToastProvider, useConfirm, SideEyeMark, type RosterEntry } from './components/ui';
import { HomeScreen } from './screens/Home';
import { LobbyScreen } from './screens/Lobby';
import { AdminScreen } from './screens/Admin';
import { LobbyBarContext, LobbyBarEnd, LobbyBarStart, type LobbyBarInfo } from './components/LobbyBar';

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

const NO_PLAYERS: readonly RosterEntry[] = [];

/** Short, plain text for a failed profile load; the details go to the console. */
function profileErrorText(err: unknown): string {
  console.warn('Loading the Spotify profile failed', err);
  if (err instanceof SpotifyError) {
    if (err.status === 0) return "Couldn't reach Spotify. Check your connection and try again.";
    if (err.status === 401) return 'Your Spotify login expired. Connect again.';
    if (err.status === 429) return 'Spotify is busy right now. Try again in a minute.';
    if (err.status >= 500) return 'Spotify is having problems. Try again in a minute.';
  }
  return "Couldn't load your Spotify profile. Try again.";
}

export function App() {
  const [route, setRoute] = useState<Route>(() => (location.pathname.endsWith('/callback') ? { name: 'home' } : readRoute()));
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [lobbyBar, setLobbyBar] = useState<LobbyBarInfo | null>(null);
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
        error: 'Please reconnect Spotify (new permission).',
      });
      return;
    }
    try {
      setSession({ status: 'ready', profile: await fetchProfile() });
    } catch (err) {
      if (err instanceof NotRegisteredError) setSession({ status: 'notRegistered', error: err.message });
      else setSession({ status: 'loggedOut', error: profileErrorText(err) });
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

  const [confirmDialog, confirm] = useConfirm();
  const inGame = !!lobbyBar?.inGame;

  const signOut = async () => {
    if (
      inGame &&
      !(await confirm({
        title: 'Disconnect Spotify?',
        text: 'You drop out of the running game.',
        confirmLabel: 'Disconnect',
        danger: true,
      }))
    )
      return;
    logout();
    setSession({ status: 'loggedOut' });
  };

  const goHome = async () => {
    if (inGame && !(await confirm({ title: 'Leave the game?', text: 'You can come back with the invite link.', confirmLabel: 'Leave' })))
      return;
    navigate('./');
  };

  return (
    <ToastProvider>
      <PlayerOrderContext.Provider value={lobbyBar?.players ?? NO_PLAYERS}>
        <div class="flex min-h-screen flex-col bg-base-200">
          <header class="sticky top-0 z-30 border-b border-base-300/70 bg-base-200/85 backdrop-blur">
            <div class="navbar mx-auto max-w-6xl flex-wrap gap-y-2 px-3 sm:px-6">
              <div class="navbar-start w-auto flex-auto gap-1">
                <a
                  href={APP_URL}
                  class="inline-flex items-center gap-2.5 rounded-field py-1 pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  onClick={(e) => {
                    e.preventDefault();
                    void goHome();
                  }}
                >
                  <SideEyeMark class={lobbyBar ? 'w-8 sm:w-11' : 'w-11'} />
                  <span class={`type-display -skew-x-6 text-xl whitespace-nowrap ${lobbyBar ? 'sr-only lg:not-sr-only' : ''}`}>
                    Side Eye
                  </span>
                </a>
                {lobbyBar && <LobbyBarStart info={lobbyBar} />}
              </div>
              <div class="navbar-end w-auto gap-1">
                {lobbyBar && <LobbyBarEnd info={lobbyBar} />}
                {session.status === 'ready' && (
                  <div class="dropdown dropdown-end">
                    <div tabIndex={0} role="button" class="btn btn-ghost gap-2 px-1 sm:pr-3">
                      <Avatar name={session.profile.name} src={session.profile.avatar} size="size-7" />
                      <span class={`hidden max-w-40 truncate font-medium ${lobbyBar ? 'xl:inline' : 'sm:inline'}`}>
                        {session.profile.name}
                      </span>
                    </div>
                    <ul
                      tabIndex={0}
                      class="menu dropdown-content z-40 mt-2 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow-xl"
                    >
                      <li>
                        <button onClick={() => void signOut()}>
                          <IconLogout class="size-4" /> Disconnect Spotify
                        </button>
                      </li>
                    </ul>
                  </div>
                )}
                <AppearancePicker />
              </div>
            </div>
          </header>

          <LobbyBarContext.Provider value={setLobbyBar}>
            <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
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
                <HomeScreen session={session} joinCode={route.name === 'lobby' ? route.code : undefined} onSessionChange={loadSession} />
              )}
            </main>
          </LobbyBarContext.Provider>

          <footer class="footer footer-center gap-2 px-4 pt-2 pb-6 text-xs text-base-content/75">
            <nav aria-label="Legal" class="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
              <a class="link hover:text-primary" href={APP_URL + 'terms.html'} target="_blank" rel="noreferrer">Terms of Service</a>
              <a class="link hover:text-primary" href={APP_URL + 'privacy.html'} target="_blank" rel="noreferrer">Privacy Policy</a>
            </nav>
            <p>Not affiliated with Spotify.</p>
          </footer>
          {confirmDialog}
        </div>
      </PlayerOrderContext.Provider>
    </ToastProvider>
  );
}
