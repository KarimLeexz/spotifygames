import { useEffect, useState } from 'preact/hooks';
import { BUILT_IN_APPS } from '../../shared/config';
import type { AccessStatus } from '../../shared/protocol';
import { openLobby, type Session } from '../app';
import { Avatar, CopyButton, IconExternal, IconSettings, SpotifyLogo, useToast } from '../components/ui';
import { REDIRECT_URI } from '../env';
import { accessStatus, requestAccess } from '../net/api';
import { randomLobbyCode } from '../net/lobbyClient';
import {
  appLabel,
  getAccessRequestToken,
  getAppChoice,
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

export function HomeScreen({ session, joinCode, onSessionChange }: Props) {
  const [choice, setChoice] = useState<AppChoice>(getAppChoice);
  // Not registered on the chosen app: open the access request form right away.
  const [showSetup, setShowSetup] = useState(session.status === 'notRegistered');
  const [code, setCode] = useState(joinCode ?? '');
  const [connecting, setConnecting] = useState(false);
  const access = useAccessRequest((c) => {
    setChoice(c);
    if (loggedInClientId() !== c.clientId) {
      logout();
      onSessionChange();
    }
  });

  const changeChoice = (c: AppChoice) => {
    setAppChoice(c);
    setChoice(c);
    logout();
    onSessionChange();
  };

  const connect = async (clientId = choice.clientId) => {
    setConnecting(true);
    await beginLogin(clientId, joinCode ? `?lobby=${joinCode}` : location.search);
  };

  const tryNextApp = () => {
    const next = nextBuiltIn(choice.clientId);
    if (!next) return;
    const c: AppChoice = { kind: 'builtin', clientId: next };
    setAppChoice(c);
    setChoice(c);
    logout();
    void connect(next);
  };

  const join = (e: Event) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) openLobby(c, false);
  };

  const ready = session.status === 'ready';

  return (
    <div class="mx-auto flex max-w-lg flex-col gap-6 py-4">
      <div class="hero">
        <div class="hero-content flex-col px-0 text-center">
          <h1 class="title-gradient pb-1 text-5xl font-black tracking-tight sm:text-6xl">
            Whose Song?
          </h1>
          <p class="max-w-md text-base-content/70">
            Everyone connects Spotify. Random songs from your libraries play — guess who has them saved.
          </p>
          <ul class="steps mt-2 w-full text-sm">
            <li class={`step ${ready ? 'step-neutral' : 'step-primary'}`}>Connect Spotify</li>
            <li class={`step ${ready ? 'step-primary' : ''}`}>Create or join</li>
            <li class="step">Guess!</li>
          </ul>
        </div>
      </div>

      {access.status?.status === 'pending' && (
        <div role="alert" class="alert alert-info alert-soft">
          <span>
            Access requested for <b>{access.status.name}</b>. Waiting for the admin to add you to{' '}
            <b>{BUILT_IN_APPS[access.status.appIndex ?? 0]?.label ?? 'an app'}</b>. This page updates automatically.
          </span>
        </div>
      )}

      <div class="card card-border bg-base-100">
        <div class="card-body gap-4">
          {session.status === 'ready' ? (
            <div class="flex items-center gap-3">
              <Avatar name={session.profile.name} src={session.profile.avatar} size="size-12" online />
              <div class="min-w-0 flex-1">
                <div class="text-sm text-base-content/60">Connected as</div>
                <div class="truncate text-lg font-semibold">{session.profile.name}</div>
              </div>
              <span class="badge badge-success badge-soft">
                <SpotifyLogo class="size-3.5" /> Spotify
              </span>
            </div>
          ) : (
            <>
              {session.status === 'notRegistered' && (
                <div role="alert" class="alert alert-warning alert-soft flex-col items-start">
                  <span>
                    Your Spotify account isn't registered for <b>{appLabel(choice)}</b> yet.{' '}
                    {choice.kind === 'builtin' && nextBuiltIn(choice.clientId)
                      ? 'If the admin added you to another app, try the next one. Otherwise request access below.'
                      : 'Request access below or use your own Spotify app.'}
                  </span>
                  {choice.kind === 'builtin' && nextBuiltIn(choice.clientId) && (
                    <button class="btn btn-sm" onClick={tryNextApp}>
                      Try next app
                    </button>
                  )}
                </div>
              )}
              {session.status === 'loggedOut' && session.error && (
                <div role="alert" class="alert alert-error alert-soft">
                  <span>{session.error}</span>
                </div>
              )}
              <button class="btn btn-success btn-lg" disabled={connecting} onClick={() => void connect()}>
                {connecting ? <span class="loading loading-spinner" /> : <SpotifyLogo class="size-6" />}
                Connect with Spotify
              </button>
              <p class="text-xs text-base-content/60">
                Needs Spotify Premium. We read your liked songs, saved albums and your own/collaborative playlists, and
                start songs on the device you pick.
              </p>
            </>
          )}

          <div class="flex items-center justify-between gap-2 text-sm">
            <span class="text-base-content/60">
              Spotify app: <b class="text-base-content">{appLabel(choice)}</b>
            </span>
            <button class="btn btn-ghost btn-xs" onClick={() => setShowSetup((s) => !s)}>
              <IconSettings class="size-4" /> {showSetup ? 'Hide' : 'Change'}
            </button>
          </div>
          {showSetup && (
            <AppSetup
              key={session.status}
              choice={choice}
              onChoice={changeChoice}
              access={access}
              initialTab={session.status === 'notRegistered' && choice.kind === 'builtin' ? 'request' : undefined}
            />
          )}
        </div>
      </div>

      <div class={`card card-border bg-base-100 ${ready ? '' : 'pointer-events-none opacity-50'}`} aria-disabled={!ready}>
        <div class="card-body gap-4">
          <h2 class="card-title">Play</h2>
          <form onSubmit={join} class="join w-full">
            <input
              class="input join-item flex-1 font-mono uppercase tracking-widest"
              placeholder="Lobby code"
              maxLength={8}
              value={code}
              onInput={(e) => setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              disabled={!ready}
            />
            <button class="btn join-item" disabled={!ready || code.length < 4}>
              Join
            </button>
          </form>
          <div class="divider my-0 text-xs text-base-content/50">or</div>
          <button class="btn btn-primary" disabled={!ready} onClick={() => openLobby(randomLobbyCode(), true)}>
            Create a new lobby
          </button>
        </div>
      </div>
    </div>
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

// ───────────────────────────── app setup ─────────────────────────────

type SetupTab = 'registered' | 'request' | 'own';

function AppSetup({
  choice,
  onChoice,
  access,
  initialTab,
}: {
  choice: AppChoice;
  onChoice: (c: AppChoice) => void;
  access: AccessState;
  initialTab?: SetupTab;
}) {
  const [tab, setTab] = useState<SetupTab>(initialTab ?? (choice.kind === 'custom' ? 'own' : 'registered'));
  return (
    <div class="rounded-box border border-base-300 p-3">
      <div role="tablist" class="tabs tabs-box tabs-sm mb-3">
        <button role="tab" class={`tab ${tab === 'registered' ? 'tab-active' : ''}`} onClick={() => setTab('registered')}>
          I'm registered
        </button>
        <button role="tab" class={`tab ${tab === 'request' ? 'tab-active' : ''}`} onClick={() => setTab('request')}>
          Request access
        </button>
        <button role="tab" class={`tab ${tab === 'own' ? 'tab-active' : ''}`} onClick={() => setTab('own')}>
          Own app
        </button>
      </div>
      {tab === 'registered' && <RegisteredTab choice={choice} onChoice={onChoice} />}
      {tab === 'request' && <RequestTab access={access} />}
      {tab === 'own' && <OwnAppTab choice={choice} onChoice={onChoice} />}
    </div>
  );
}

function RegisteredTab({ choice, onChoice }: { choice: AppChoice; onChoice: (c: AppChoice) => void }) {
  return (
    <div class="flex flex-col gap-2 text-sm">
      <p class="text-base-content/70">Pick the app the admin added you to. If you don't know, just try them in order.</p>
      {BUILT_IN_APPS.map((a) => (
        <label key={a.clientId} class="flex cursor-pointer items-center gap-3 rounded-btn p-1 hover:bg-base-200">
          <input
            type="radio"
            name="app"
            class="radio radio-sm radio-primary"
            checked={choice.kind === 'builtin' && choice.clientId === a.clientId}
            onChange={() => onChoice({ kind: 'builtin', clientId: a.clientId })}
          />
          {a.label}
        </label>
      ))}
    </div>
  );
}

function RequestTab({ access }: { access: AccessState }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  if (access.status?.status === 'pending') {
    return (
      <div class="flex flex-col gap-2 text-sm">
        <p>
          Request sent. Once the admin has added you, this page switches to the right app automatically and you can
          connect.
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
      <p class="text-base-content/70">
        Spotify only lets registered accounts use an app. Send your details and the admin adds you (your e-mail is
        deleted again afterwards).
      </p>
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
        {busy && <span class="loading loading-spinner loading-xs" />} Request access
      </button>
    </form>
  );
}

function OwnAppTab({ choice, onChoice }: { choice: AppChoice; onChoice: (c: AppChoice) => void }) {
  const [id, setId] = useState(choice.kind === 'custom' ? choice.clientId : '');
  const valid = /^[0-9a-f]{32}$/i.test(id.trim());
  return (
    <div class="flex flex-col gap-3 text-sm">
      <p class="text-base-content/70">No waiting: create your own free Spotify app (takes ~3 minutes, needs Premium).</p>
      <ol class="list-decimal space-y-1.5 pl-5">
        <li>
          Open the{' '}
          <a class="link link-primary" href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
            Spotify Developer Dashboard <IconExternal class="inline size-3" />
          </a>{' '}
          and log in. Accept the terms if asked.
        </li>
        <li>
          Click <b>Create app</b>. Any name and description.
        </li>
        <li>
          Add this <b>Redirect URI</b> and click <b>Add</b>:
          <div class="join mt-1 w-full">
            <input class="input input-sm join-item flex-1 font-mono text-xs" readOnly value={REDIRECT_URI} />
            <CopyButton text={REDIRECT_URI} class="btn btn-sm join-item" />
          </div>
        </li>
        <li>
          Tick <b>Web API</b>, accept the terms and <b>Save</b>.
        </li>
        <li>
          Copy the <b>Client ID</b> (not the secret) and paste it here:
        </li>
      </ol>
      <div class="join w-full">
        <input
          class="input input-sm join-item flex-1 font-mono"
          placeholder="Client ID"
          value={id}
          onInput={(e) => setId(e.currentTarget.value.trim())}
        />
        <button class="btn btn-primary btn-sm join-item" disabled={!valid} onClick={() => onChoice({ kind: 'custom', clientId: id.trim() })}>
          Use
        </button>
      </div>
      {choice.kind === 'custom' && (
        <button class="btn btn-ghost btn-xs self-start" onClick={() => onChoice({ kind: 'builtin', clientId: BUILT_IN_APPS[0].clientId })}>
          Stop using my own app
        </button>
      )}
    </div>
  );
}
