import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import eyes from '../side-eye.svg?no-inline';
import { BUILT_IN_APPS } from '../../shared/config';
import type { AccessStatus } from '../../shared/protocol';
import { navigate, openLobby, type Session } from '../app';
import { Avatar, CopyButton, HouseSleeve, IconExternal, SleeveStack, SpotifyLogo, useToast } from '../components/ui';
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
  const [firstVisit] = useState(() => !hasAppChoice() && !loggedInClientId() && session.status === 'loggedOut');
  const [method, setMethod] = useState<Method>(() => {
    if (getAccessRequestToken()) return 'request';
    if (firstVisit || choice.kind === 'custom') return 'own';
    // Refused on the last built-in app: requesting access is the way forward.
    if (session.status === 'notRegistered' && !nextBuiltIn(choice.clientId)) return 'request';
    return 'registered';
  });
  // Returning visitors see a one-line summary of their choice; new visitors pick first.
  const [editing, setEditing] = useState(
    () => firstVisit || session.status === 'notRegistered' || method === 'request',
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
  const canConnect = method === 'registered' || (method === 'own' && ownValid);

  const onConnect = () => {
    if (method === 'own') {
      if (!ownValid) return;
      choose({ kind: 'custom', clientId: ownId });
      void connect(ownId);
    } else if (method === 'registered') {
      // App 1 is preselected inside this option, so it may never fire onChange.
      setAppChoice(choice);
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

  const connectButton = (
    <button
      class="btn btn-primary btn-lg h-auto min-h-13 w-full py-2 disabled:text-base-content/65"
      disabled={connecting || !canConnect}
      onClick={onConnect}
    >
      {connecting ? <span class="loading loading-spinner" /> : <SpotifyLogo class="size-6" />}
      Continue with Spotify
    </button>
  );

  return (
    <div class="grid grid-cols-1 items-center gap-7 lg:min-h-[calc(100dvh-12rem)] lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-12">
      <HomeHero />

      <div class="mx-auto flex w-full max-w-[27rem] min-w-0 flex-col gap-4">
        {joinCode && !ready && (
          <div class="flex items-center justify-between gap-3 rounded-box border border-primary/40 bg-primary/10 px-4 py-3">
            <span class="text-sm">Invited to lobby</span>
            <span class="type-wide text-xl tracking-[0.2em]">{joinCode}</span>
          </div>
        )}

        <section class="card bg-base-100 shadow-surface">
          <div class="card-body gap-4 p-5 sm:gap-5 sm:p-8">
            {ready ? (
              <>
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
                {!joinCode && <PlayControls />}
              </>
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

                <h2 class="type-display text-2xl min-[380px]:text-3xl">Connect Spotify</h2>
                {editing ? (
                  <MethodPicker
                    method={method}
                    onMethod={pickMethod}
                    choice={choice}
                    onChoice={choose}
                    access={access}
                    ownId={ownId}
                    onOwnId={setOwnId}
                  >
                    {connectButton}
                  </MethodPicker>
                ) : (
                  <>
                    <div class="flex items-center justify-between gap-2 rounded-field bg-base-200 py-1.5 pr-1.5 pl-4 text-sm">
                      <span>
                        Using <b>{appLabel(choice)}</b>
                      </span>
                      <button class="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
                        Change
                      </button>
                    </div>
                    {connectButton}
                  </>
                )}
                <p class="-mt-2 text-center text-xs text-base-content/70">Requires Spotify Premium.</p>
              </>
            )}
          </div>
        </section>

        {joinCode && (
          <button class="btn btn-ghost btn-sm self-center" onClick={() => navigate('./')}>
            Not invited? Go to the start page
          </button>
        )}
      </div>
    </div>
  );
}

/** Keep pointer updates local to the artwork, without re-rendering the login form. */
function WatchingEyes() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const face = ref.current!;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    let visible = false;
    let blinkTimer: number;
    let frame = 0;
    const reset = () => {
      cancelAnimationFrame(frame);
      face.style.removeProperty('--gaze');
    };
    const follow = ({ clientX, clientY, pointerType }: PointerEvent) => {
      if (pointerType === 'touch') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = face.getBoundingClientRect();
        const x = clientX - rect.left - rect.width / 2;
        const y = clientY - rect.top - rect.height / 2;
        const distance = Math.max(rect.width * 0.8, Math.hypot(x, y));
        face.style.setProperty('--gaze', `translate(${13 * x / distance}px, ${10 * y / distance}px)`);
      });
    };
    const blink = () => {
      blinkTimer = window.setTimeout(() => {
        face.animate([{ scale: '1 1' }, { scale: '1 0.06' }, { scale: '1 1' }], {
          duration: 170, easing: 'ease-in-out',
        });
        blink();
      }, 4000 + Math.random() * 5000);
    };
    const stop = () => {
      window.removeEventListener('pointermove', follow);
      document.removeEventListener('pointerleave', reset);
      window.clearTimeout(blinkTimer);
      reset();
    };
    const sync = () => {
      stop();
      if (!visible || document.hidden || !motion.matches) return;
      window.addEventListener('pointermove', follow);
      document.addEventListener('pointerleave', reset);
      blink();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(face);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      stop();
    };
  }, []);

  return (
    <svg ref={ref} viewBox="0 0 202 124">
      {[52, 150].map((x) => (
        <g key={x} transform={`translate(${x} 62) rotate(16)`}>
          <use href={`${eyes}#white`} />
          <use href={`${eyes}#iris`} class="record-iris" />
        </g>
      ))}
    </svg>
  );
}

function HomeHero() {
  const [turning, setTurning] = useState(false);
  return (
    <div class="flex flex-col items-center gap-6 lg:gap-10">
      <h1 class="sr-only">Side Eye</h1>
      <div class={`home-record relative -rotate-5 ${turning ? 'is-turning' : ''}`}
        onAnimationEnd={(event) => {
          if (event.animationName === 'vinyl-spin' || event.animationName === 'label-flash') setTurning(false);
        }}
      >
        <SleeveStack size="var(--cover-size)" peek={0.57} fromPeek={0}>
          <HouseSleeve><WatchingEyes /></HouseSleeve>
        </SleeveStack>
        <button
          type="button"
          class="absolute inset-0 z-10 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4"
          aria-label="Spin the record"
          onClick={() => setTurning(true)}
        />
      </div>
      <p class="text-center text-base text-balance text-base-content/75 sm:text-lg">
        <strong class="type-wide mb-1 block text-2xl text-base-content sm:text-3xl">
          You saved <em class="text-primary">that?</em>
        </strong>
        Guess whose Spotify library each song came from.
      </p>
    </div>
  );
}

function PlayControls() {
  const [code, setCode] = useState('');
  const join = (e: Event) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) openLobby(c, false);
  };
  return (
    <>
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
    </>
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
  { id: 'own', title: 'Use my own developer app' },
  { id: 'registered', title: "I've been added" },
  { id: 'request', title: 'Request access' },
];

function MethodPicker({
  children,
  method,
  onMethod,
  choice,
  onChoice,
  access,
  ownId,
  onOwnId,
}: {
  children: ComponentChildren;
  method: Method;
  onMethod: (m: Method) => void;
  choice: AppChoice;
  onChoice: (c: AppChoice) => void;
  access: AccessState;
  ownId: string;
  onOwnId: (id: string) => void;
}) {
  return (
    <fieldset class="divide-y divide-base-content/15 border-y border-base-content/15">
      <legend class="sr-only">How do you connect?</legend>
      {METHODS.map((m) => {
        const active = method === m.id;
        return (
          <div key={m.id}>
            <label class="flex cursor-pointer items-center gap-3 py-3 text-base hover:text-primary sm:py-4">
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
              <div class="flex flex-col gap-4 pb-4 sm:pl-8">
                {m.id === 'registered' && <RegisteredApps choice={choice} onChoice={onChoice} />}
                {m.id === 'request' && <RequestForm access={access} />}
                {m.id === 'own' && <OwnAppSetup id={ownId} onId={onOwnId} />}
                {m.id !== 'request' && children}
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

function RegisteredApps({ choice, onChoice }: { choice: AppChoice; onChoice: (c: AppChoice) => void }) {
  return (
    <div class="text-sm">
      <div class="join w-full">
        {BUILT_IN_APPS.map((a) => (
          <input
            key={a.clientId}
            type="radio"
            name="builtin-app"
            class="btn btn-sm join-item flex-1 checked:bg-primary checked:text-primary-content"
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
            Stop checking on this device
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
      <input class="input input-sm w-full" aria-label="Your name" placeholder="Your name" required maxLength={40} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <input
        class="input input-sm w-full"
        type="email"
        aria-label="Spotify account email"
        placeholder="Spotify account email"
        required
        value={email}
        onInput={(e) => setEmail(e.currentTarget.value)}
      />
      <button class="btn btn-primary" disabled={busy}>
        {busy && <span class="loading loading-spinner loading-xs" />} Send request
      </button>
    </form>
  );
}

function OwnAppSetup({ id, onId }: { id: string; onId: (id: string) => void }) {
  const valid = CLIENT_ID_RE.test(id);
  return (
    <div class="flex flex-col gap-3 text-sm">
      <ol class="list-decimal space-y-2 pl-5">
        <li>
          Create an app in the{' '}
          <a class="link link-primary" href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
            Spotify dashboard <IconExternal class="inline size-3" />
          </a>{' '}
          and select <b>Web API</b>.
        </li>
        <li>
          Add this <b>Redirect URI</b> and save.
          <div class="join mt-1.5 w-full">
            <input class="input input-sm join-item min-w-0 flex-1 font-mono text-xs" readOnly aria-label="Redirect URI" value={REDIRECT_URI} />
            <CopyButton text={REDIRECT_URI} label="Copy redirect URI" labelClass="sr-only" class="btn btn-sm join-item" />
          </div>
        </li>
        <li>Paste the <b>Client ID</b> here. Keep the secret private.</li>
      </ol>
      <input
        class={`input input-sm w-full font-mono ${id && !valid ? 'input-error' : ''}`}
        aria-label="Client ID"
        aria-invalid={!!id && !valid}
        placeholder="Client ID"
        value={id}
        onInput={(e) => onId(e.currentTarget.value.trim())}
      />
      {id && !valid && <p class="text-error">Check the Client ID. It should contain 32 characters (0–9 and a–f).</p>}
    </div>
  );
}
