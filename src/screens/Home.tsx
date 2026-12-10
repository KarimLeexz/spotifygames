import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { BUILT_IN_APPS } from '../../shared/config';
import type { AccessStatus } from '../../shared/protocol';
import { navigate, openLobby, type Session } from '../app';
import { Avatar, CopyButton, IconExternal, SleeveStack, SpotifyLogo, useToast } from '../components/ui';
import { REDIRECT_URI } from '../env';
import { accessStatus, requestAccess } from '../net/api';
import { randomLobbyCode } from '../net/lobbyClient';
import {
  appLabel,
  getAccessRequestToken,
  getAppChoice,
  hasAppChoice,
  nextBuiltIn,
  setAccessRequestToken,
  setAppChoice,
  type AppChoice,
} from '../spotify/apps';
import { beginLogin, loggedInClientId, logout } from '../spotify/auth';

interface Props {
  session: Session;
  joinCode?: string;
  onSessionChange: () => void;
}

/** How the player gets an app their Spotify account may use. */
type Method = 'registered' | 'request' | 'own';

const CLIENT_ID_RE = /^[0-9a-f]{32}$/i;

export function HomeScreen({ session, joinCode, onSessionChange }: Props) {
  const ready = session.status === 'ready';
  const [choice, setChoice] = useState<AppChoice>(getAppChoice);
  const [method, setMethod] = useState<Method>(() => {
    if (getAccessRequestToken()) return 'request';
    if (choice.kind === 'custom') return 'own';
    // Refused on the last built-in app: requesting access is the way forward.
    if (session.status === 'notRegistered' && !nextBuiltIn(choice.clientId)) return 'request';
    return 'registered';
  });
  // Returning visitors see a one-line summary of their choice; new visitors pick first.
  const [editing, setEditing] = useState(
    () => !(hasAppChoice() || loggedInClientId()) || session.status === 'notRegistered' || !!getAccessRequestToken(),
  );
  const [ownId, setOwnId] = useState(choice.kind === 'custom' ? choice.clientId : '');
  const [connecting, setConnecting] = useState(false);

  const access = useAccessRequest((c) => {
    setChoice(c);
    setMethod('registered');
    setEditing(false);
    if (loggedInClientId() !== c.clientId) {
      logout();
      onSessionChange();
    }
  });

  const choose = (c: AppChoice) => {
    setAppChoice(c);
    setChoice(c);
  };

  const pickMethod = (m: Method) => {
    setMethod(m);
    // Leaving "own app" switches back to the built-in apps.
    if (m === 'registered' && choice.kind === 'custom') choose({ kind: 'builtin', clientId: BUILT_IN_APPS[0].clientId });
  };

  const connect = async (clientId: string) => {
    setConnecting(true);
    await beginLogin(clientId, joinCode ? `?lobby=${joinCode}` : location.search);
  };

  const ownValid = CLIENT_ID_RE.test(ownId);
  const pending = access.status?.status === 'pending';
  const canConnect = method === 'registered' || (method === 'own' && ownValid);

  const onConnect = () => {
    if (method === 'own') {
      if (!ownValid) return;
      choose({ kind: 'custom', clientId: ownId });
      void connect(ownId);
    } else if (method === 'registered') {
      void connect(choice.clientId);
    }
  };

  const tryNextApp = () => {
    const next = nextBuiltIn(choice.clientId);
    if (!next) return;
    choose({ kind: 'builtin', clientId: next });
    logout();
    void connect(next);
  };

  const connectLabel =
    method === 'request' ? (pending ? 'Waiting for access…' : 'Request access first') : method === 'own' && !ownValid ? 'Paste your Client ID first' : 'Connect with Spotify';

  return (
    <div class="grid grid-cols-1 items-center gap-10 lg:min-h-[calc(100vh-12rem)] lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-16">
      <HomeHero />

      <div class="flex flex-col gap-4">
        {joinCode && !ready && (
          <div class="flex items-center justify-between gap-3 rounded-box border border-primary/40 bg-primary/10 px-4 py-3">
            <span class="text-sm">Invited to lobby</span>
            <span class="type-wide text-xl tracking-[0.2em]">{joinCode}</span>
          </div>
        )}

        <section class="card bg-base-100 shadow-surface">
          <div class="card-body gap-4 p-5 sm:p-6">
            {ready ? (
              <div class="flex items-center gap-3">
                <Avatar name={session.profile.name} src={session.profile.avatar} size="size-12" online />
                <div class="min-w-0 flex-1">
                  <div class="text-sm text-base-content/70">Connected as</div>
                  <div class="type-wide truncate text-lg">{session.profile.name}</div>
                </div>
                <span class="badge badge-success badge-soft badge-sm">
                  <SpotifyLogo class="size-3.5" /> {appLabel(choice)}
                </span>
              </div>
            ) : (
              <>
                {session.status === 'notRegistered' && (
                  <div role="alert" class="alert alert-warning alert-soft flex-col items-start">
                    <span>
                      Not registered for <b>{appLabel(choice)}</b> yet.
                    </span>
                    {choice.kind === 'builtin' && nextBuiltIn(choice.clientId) && (
                      <button class="btn btn-sm" onClick={tryNextApp}>
                        Try {appLabel({ kind: 'builtin', clientId: nextBuiltIn(choice.clientId)! })}
                      </button>
                    )}
                  </div>
                )}
                {session.status === 'loggedOut' && session.error && (
                  <div role="alert" class="alert alert-error alert-soft">
                    <span>{session.error}</span>
                  </div>
                )}

                <StepTitle n={1}>How do you connect?</StepTitle>
                {editing ? (
                  <MethodPicker
                    method={method}
                    onMethod={pickMethod}
                    choice={choice}
                    onChoice={choose}
                    access={access}
                    ownId={ownId}
                    onOwnId={setOwnId}
                  />
                ) : (
                  <div class="flex items-center justify-between gap-2 rounded-field bg-base-200 py-1.5 pr-1.5 pl-4 text-sm">
                    <span>
                      Using <b>{appLabel(choice)}</b>
                    </span>
                    <button class="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
                      Change
                    </button>
                  </div>
                )}

                <StepTitle n={2}>Connect</StepTitle>
                <button class="btn btn-primary btn-lg" disabled={connecting || !canConnect} onClick={onConnect}>
                  {connecting ? <span class="loading loading-spinner" /> : <SpotifyLogo class="size-6" />}
                  {connectLabel}
                </button>
                <p class="-mt-1 text-center text-xs text-base-content/70">Requires Spotify Premium.</p>
              </>
            )}
          </div>
        </section>

        {joinCode ? (
          <button class="btn btn-ghost btn-sm self-center" onClick={() => navigate('./')}>
            Not invited? Go to the start page
          </button>
        ) : (
          ready && <PlayCard />
        )}
      </div>
    </div>
  );
}

/** The wordmark printed on a record sleeve. */
function HomeHero() {
  return (
    <div class="flex flex-col items-center gap-7 lg:items-start">
      <SleeveStack size="clamp(13rem, 30vw, 22rem)" peek={0.42} fromPeek={0} class="-rotate-2">
        <div class="flex h-full flex-col justify-end bg-primary p-[8%] text-primary-content">
          <h1 class="type-display text-[calc(var(--s)*0.19)]">
            Whose
            <br />
            Song?
          </h1>
        </div>
      </SleeveStack>
      <p class="max-w-sm text-center text-lg text-base-content/70 lg:text-left">
        Songs from everyone's Spotify library. Guess whose they are.
      </p>
    </div>
  );
}

function StepTitle({ n, children }: { n: number; children: ComponentChildren }) {
  return (
    <h2 class="flex items-center gap-2.5 font-semibold">
      <span class="type-wide grid size-6 place-items-center rounded-full border border-base-content/25 text-xs tabular-nums">{n}</span>
      {children}
    </h2>
  );
}

function PlayCard() {
  const [code, setCode] = useState('');
  const join = (e: Event) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) openLobby(c, false);
  };
  return (
    <section class="card bg-base-100 shadow-surface">
      <div class="card-body gap-4 p-5 sm:p-6">
        <button class="btn btn-primary btn-lg" onClick={() => openLobby(randomLobbyCode(), true)}>
          Create a new lobby
        </button>
        <div class="divider my-0 text-xs text-base-content/70">or join one</div>
        <form onSubmit={join} class="join w-full">
          <input
            class="input input-lg join-item type-wide min-w-0 flex-1 tracking-[0.25em] uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
            placeholder="Lobby code"
            aria-label="Lobby code"
            maxLength={8}
            value={code}
            onInput={(e) => setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
          <button class="btn btn-lg btn-neutral join-item" disabled={code.length < 4}>
            Join
          </button>
        </form>
      </div>
    </section>
  );
}

// ───────────────────────────── access requests ─────────────────────────────

interface AccessState {
  status: AccessStatus | null;
  submit(name: string, email: string): Promise<void>;
  clear(): void;
}

function useAccessRequest(onActive: (c: AppChoice) => void): AccessState {
  const toast = useToast();
  const [token, setToken] = useState<string | null>(getAccessRequestToken);
  const [status, setStatus] = useState<AccessStatus | null>(null);

  useEffect(() => {
    if (!token) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const s = await accessStatus(token);
        if (stop) return;
        setStatus(s);
        if (s.status === 'active' && s.clientId) {
          const c: AppChoice = { kind: 'builtin', clientId: s.clientId };
          setAppChoice(c);
          onActive(c);
          setAccessRequestToken(null);
          setToken(null);
          toast(`You're in! You were added to ${BUILT_IN_APPS[s.appIndex ?? 0]?.label}. Connect Spotify now.`, 'success');
          return;
        }
        if (s.status === 'unknown') {
          setAccessRequestToken(null);
          setToken(null);
          return;
        }
      } catch {
        /* server unreachable: retry later */
      }
      if (!stop) timer = setTimeout(poll, 15_000);
    };
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [token]);

  return {
    status,
    async submit(name, email) {
      const res = await requestAccess(name, email);
      setAccessRequestToken(res.token);
      setStatus(res.status);
      setToken(res.token);
    },
    clear() {
      setAccessRequestToken(null);
      setToken(null);
      setStatus(null);
    },
  };
}

// ───────────────────────────── connection method ─────────────────────────────

const METHODS: { id: Method; title: string }[] = [
  { id: 'registered', title: "I've been added" },
  { id: 'request', title: 'Request access' },
  { id: 'own', title: 'Own developer app' },
];

function MethodPicker({
  method,
  onMethod,
  choice,
  onChoice,
  access,
  ownId,
  onOwnId,
}: {
  method: Method;
  onMethod: (m: Method) => void;
  choice: AppChoice;
  onChoice: (c: AppChoice) => void;
  access: AccessState;
  ownId: string;
  onOwnId: (id: string) => void;
}) {
  return (
    <div class="flex flex-col gap-2">
      {METHODS.map((m) => {
        const active = method === m.id;
        return (
          <div key={m.id} class={`rounded-box border transition-colors ${active ? 'border-primary/60 bg-primary/8' : 'border-base-300 hover:border-base-content/25'}`}>
            <label class="flex cursor-pointer items-center gap-3 p-3">
              <input
                type="radio"
                name="connect-method"
                class="radio radio-sm radio-primary"
                checked={active}
                onChange={() => onMethod(m.id)}
              />
              <span class="font-semibold">{m.title}</span>
            </label>
            {active && (
              <div class="px-3 pb-3 pl-10">
                {m.id === 'registered' && <RegisteredApps choice={choice} onChoice={onChoice} />}
                {m.id === 'request' && <RequestForm access={access} />}
                {m.id === 'own' && <OwnAppSetup id={ownId} onId={onOwnId} />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function RegisteredApps({ choice, onChoice }: { choice: AppChoice; onChoice: (c: AppChoice) => void }) {
  return (
    <div class="text-sm">
      <div class="join">
        {BUILT_IN_APPS.map((a) => (
          <input
            key={a.clientId}
            type="radio"
            name="builtin-app"
            class="btn btn-sm join-item"
            aria-label={a.label}
            checked={choice.kind === 'builtin' && choice.clientId === a.clientId}
            onChange={() => onChoice({ kind: 'builtin', clientId: a.clientId })}
          />
        ))}
      </div>
    </div>
  );
}

function RequestForm({ access }: { access: AccessState }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  if (access.status?.status === 'pending') {
    const app = BUILT_IN_APPS[access.status.appIndex ?? 0]?.label ?? 'an app';
    return (
      <div class="flex flex-col gap-2 text-sm">
        <p class="flex items-center gap-2">
          <span class="loading loading-dots loading-xs" />
          Waiting for the admin to add you to <b>{app}</b>
        </p>
        <button class="btn btn-ghost btn-xs self-start" onClick={access.clear}>
          Cancel request
        </button>
      </div>
    );
  }

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try {
      await access.submit(name.trim(), email.trim());
      toast('Request sent!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="flex flex-col gap-2 text-sm" onSubmit={submit}>
      <input class="input input-sm w-full" placeholder="Your name" required maxLength={40} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <input
        class="input input-sm w-full"
        type="email"
        placeholder="E-mail of your Spotify account"
        required
        value={email}
        onInput={(e) => setEmail(e.currentTarget.value)}
      />
      <button class="btn btn-primary btn-sm self-start" disabled={busy}>
        {busy && <span class="loading loading-spinner loading-xs" />} Send request
      </button>
    </form>
  );
}

function OwnAppSetup({ id, onId }: { id: string; onId: (id: string) => void }) {
  const valid = CLIENT_ID_RE.test(id);
  return (
    <div class="flex flex-col gap-3 text-sm">
      <ol class="list-decimal space-y-1.5 pl-5">
        <li>
          Open the{' '}
          <a class="link link-primary" href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
            Spotify Developer Dashboard <IconExternal class="inline size-3" />
          </a>{' '}
and log in.
        </li>
        <li>
<b>Create app</b> (any name and description).
        </li>
        <li>
Add this <b>Redirect URI</b>:
          <div class="join mt-1 w-full">
            <input class="input input-sm join-item flex-1 font-mono text-xs" readOnly value={REDIRECT_URI} />
            <CopyButton text={REDIRECT_URI} class="btn btn-sm join-item" />
          </div>
        </li>
        <li>
Tick <b>Web API</b> and <b>Save</b>.
        </li>
        <li>
Paste the <b>Client ID</b> (not the secret):
        </li>
      </ol>
      <input
        class={`input input-sm w-full font-mono ${id && !valid ? 'input-error' : ''}`}
        placeholder="Client ID"
        value={id}
        onInput={(e) => onId(e.currentTarget.value.trim())}
      />
    </div>
  );
}
