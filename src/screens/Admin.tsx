import { useEffect, useState } from 'preact/hooks';
import { BUILT_IN_APPS } from '../../shared/config';
import { CopyButton, IconExternal, IconRefresh, useConfirm, useToast } from '../components/ui';
import { REDIRECT_URI } from '../env';
import { admin, type AdminList } from '../net/api';

const PW_KEY = 'sg.adminPw';

export function AdminScreen() {
  const toast = useToast();
  const [password, setPassword] = useState(() => sessionStorage.getItem(PW_KEY) ?? '');
  const [data, setData] = useState<AdminList | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [confirmDialog, confirm] = useConfirm();
  const remove = async (id: string, title: string, text?: string) => {
    if (await confirm({ title, text, confirmLabel: 'Remove', danger: true })) void act('remove', { id });
  };
  const [newApp, setNewApp] = useState(0);

  const refresh = async (pw = password) => {
    setBusy(true);
    try {
      const d = await admin<AdminList>(pw, 'list');
      setData(d);
      sessionStorage.setItem(PW_KEY, pw);
    } catch (err) {
      setData(null);
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (password) void refresh();
  }, []);

  const act = async (action: string, body: Record<string, unknown>) => {
    try {
      await admin(password, action, body);
      await refresh();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!data) {
    return (
      <form
        class="card mx-auto mt-10 max-w-sm bg-base-100"
        onSubmit={(e) => {
          e.preventDefault();
          void refresh();
        }}
      >
        <div class="card-body gap-3">
          <h2 class="type-wide text-xl">Admin</h2>
          <label class="sr-only" for="admin-password">
            Admin password
          </label>
          <input
            id="admin-password"
            type="password"
            class="input w-full"
            placeholder="Admin password"
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
            autoFocus
          />
          <button class="btn btn-primary" disabled={busy || !password}>
            {busy && <span class="loading loading-spinner loading-sm" />} Log in
          </button>
        </div>
      </form>
    );
  }

  const pending = data.entries.filter((e) => e.status === 'pending');
  const active = data.entries.filter((e) => e.status === 'active');
  const label = (i: number) => BUILT_IN_APPS[i]?.label ?? 'Unknown app (removed from config)';
  const dashboard = (i: number) =>
    BUILT_IN_APPS[i] ? `https://developer.spotify.com/dashboard/${BUILT_IN_APPS[i].clientId}/users` : 'https://developer.spotify.com/dashboard';

  return (
    <div class="flex flex-col gap-4">
      <div class="flex items-center gap-2">
        <h1 class="type-display text-3xl">Admin</h1>
        <button class="btn btn-ghost btn-sm" aria-label="Refresh" onClick={() => void refresh()} disabled={busy}>
          <IconRefresh class="size-4" />
        </button>
        <div class="flex-1" />
        <button
          class="btn btn-ghost btn-sm"
          onClick={() => {
            sessionStorage.removeItem(PW_KEY);
            setPassword('');
            setData(null);
          }}
        >
          Log out
        </button>
      </div>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {data.apps.map((a, i) => (
          <div key={a.clientId} class="card bg-base-100">
            <div class="card-body gap-1 p-4">
              <div class="type-wide">{a.label}</div>
              <progress class="progress progress-primary" value={a.used} max={a.capacity} />
              <div class="text-xs text-base-content/70">
                {a.used} / {a.capacity} users
              </div>
              <a class="link link-primary text-xs" href={dashboard(i)} target="_blank" rel="noreferrer">
                Open dashboard <IconExternal class="inline size-3" />
              </a>
            </div>
          </div>
        ))}
      </div>

      <div class="card bg-base-100">
        <div class="card-body">
          <h2 class="type-wide text-lg">Pending requests ({pending.length})</h2>
          {pending.length === 0 ? (
            <p class="text-sm text-base-content/70">Nothing to do.</p>
          ) : (
            <div class="overflow-x-auto">
              <table class="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Spotify e-mail</th>
                    <th>App</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pending.map((e) => (
                    <tr key={e.id}>
                      <td class="font-medium">
                        <span class="mr-1">{e.name}</span>
                        <CopyButton text={e.name} class="btn btn-ghost btn-xs" />
                      </td>
                      <td>
                        <span class="mr-1 font-mono text-sm">{e.email}</span>
                        <CopyButton text={e.email ?? ''} class="btn btn-ghost btn-xs" />
                      </td>
                      <td>
                        <select class="select select-xs" value={e.appIndex} onChange={(ev) => void act('move', { id: e.id, appIndex: Number(ev.currentTarget.value) })}>
                          {BUILT_IN_APPS.map((a, i) => (
                            <option key={a.clientId} value={i}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td class="flex flex-wrap justify-end gap-1">
                        <a class="btn btn-xs" href={dashboard(e.appIndex)} target="_blank" rel="noreferrer">
                          Open {label(e.appIndex)} <IconExternal class="size-3" />
                        </a>
                        <button class="btn btn-success btn-xs" onClick={() => void act('done', { id: e.id })}>
                          Added → Done
                        </button>
                        <button class="btn btn-ghost btn-xs" onClick={() => void remove(e.id, `Reject ${e.name}?`)}>
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p class="text-xs text-base-content/70">
            In the Spotify dashboard: <b>User Management</b> → enter name + e-mail → <b>Add user</b>. Then click "Done" here
            (the e-mail is deleted from the server).
          </p>
        </div>
      </div>

      <div class="card bg-base-100">
        <div class="card-body">
          <h2 class="type-wide text-lg">Registered users ({active.length})</h2>
          <ul class="flex flex-col gap-1">
            {active.map((e) => (
              <li key={e.id} class="flex items-center gap-2">
                <span class="flex-1">{e.name}</span>
                <span class="badge badge-ghost">{label(e.appIndex)}</span>
                <button
                  class="btn btn-ghost btn-xs"
                  onClick={() => void remove(e.id, `Remove ${e.name}?`, 'Also remove them in the Spotify dashboard to free the slot there.')}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <form
            class="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) void act('add', { name: newName.trim(), appIndex: newApp }).then(() => setNewName(''));
            }}
          >
            <label class="flex flex-col gap-1 text-xs">
              Already registered user
              <input class="input input-sm" placeholder="Name" value={newName} onInput={(e) => setNewName(e.currentTarget.value)} />
            </label>
            <select class="select select-sm w-auto" value={newApp} onChange={(e) => setNewApp(Number(e.currentTarget.value))}>
              {BUILT_IN_APPS.map((a, i) => (
                <option key={a.clientId} value={i}>
                  {a.label}
                </option>
              ))}
            </select>
            <button class="btn btn-sm">Add</button>
          </form>
          <p class="text-xs text-base-content/70">Use this to count people you added in the dashboard by hand (incl. yourself if needed).</p>
        </div>
      </div>

      <div class="text-xs text-base-content/70">
        Redirect URI every app needs: <code>{REDIRECT_URI}</code> (plus the local/production counterpart).
      </div>
      {confirmDialog}
    </div>
  );
}
