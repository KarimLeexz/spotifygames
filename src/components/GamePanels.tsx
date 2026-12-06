import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { SETTINGS_LIMITS, type ClientMsg, type LobbyView, type Settings, type TrackInfo } from '../../shared/protocol';
import { Avatar, IconCheck, IconMusic, IconX } from './ui';

interface PanelProps {
  view: LobbyView;
  isHost: boolean;
  send: (msg: ClientMsg) => boolean;
}

// ───────────────────────────── lobby / settings ─────────────────────────────

function NumberSetting({
  label,
  hint,
  field,
  settings,
  disabled,
  onCommit,
}: {
  label: string;
  hint?: string;
  field: keyof typeof SETTINGS_LIMITS;
  settings: Settings;
  disabled: boolean;
  onCommit: (patch: Partial<Settings>) => void;
}) {
  const [value, setValue] = useState(String(settings[field]));
  useEffect(() => setValue(String(settings[field])), [settings[field]]);
  const [min, max] = SETTINGS_LIMITS[field];
  const commit = () => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return setValue(String(settings[field]));
    onCommit({ [field]: Math.min(max, Math.max(min, n)) });
  };
  return (
    <label class="flex flex-col gap-1">
      <span class="text-sm font-medium">{label}</span>
      <input
        type="number"
        class="input input-sm w-full"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onInput={(e) => setValue(e.currentTarget.value)}
        onChange={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {hint && <span class="text-xs text-base-content/50">{hint}</span>}
    </label>
  );
}

function SettingsCard({ view, isHost, send }: PanelProps) {
  const s = view.settings;
  const update = (patch: Partial<Settings>) => send({ t: 'settings', settings: patch });
  const disabled = !isHost;
  return (
    <div class="card bg-base-100 shadow-sm">
      <div class="card-body gap-4">
        <div class="flex items-center justify-between">
          <h2 class="card-title">Lobby settings</h2>
          {!isHost && <span class="text-xs text-base-content/50">Only the host can change these</span>}
        </div>
        <div class="flex flex-col gap-1">
          <span class="text-sm font-medium">Game ends after</span>
          <div class="join">
            <button
              class={`btn btn-sm join-item ${s.mode === 'rounds' ? 'btn-primary' : ''}`}
              disabled={disabled}
              onClick={() => update({ mode: 'rounds' })}
            >
              Number of rounds
            </button>
            <button
              class={`btn btn-sm join-item ${s.mode === 'score' ? 'btn-primary' : ''}`}
              disabled={disabled}
              onClick={() => update({ mode: 'score' })}
            >
              Target score
            </button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {s.mode === 'rounds' ? (
            <NumberSetting label="Rounds" field="rounds" settings={s} disabled={disabled} onCommit={update} />
          ) : (
            <NumberSetting label="Target score" field="targetScore" settings={s} disabled={disabled} onCommit={update} />
          )}
          <NumberSetting label="Correct guess" hint="points per right person" field="correctPoints" settings={s} disabled={disabled} onCommit={update} />
          <NumberSetting label="Wrong guess" hint="points subtracted" field="wrongPoints" settings={s} disabled={disabled} onCommit={update} />
          <NumberSetting label="Vote time" hint="seconds" field="voteSeconds" settings={s} disabled={disabled} onCommit={update} />
        </div>
      </div>
    </div>
  );
}

export function LobbyPanel({ view, isHost, send }: PanelProps) {
  const ready = view.players.filter((p) => p.library === 'ready');
  const loading = view.players.filter((p) => p.library === 'loading' || p.library === 'uploading' || p.library === 'none');
  return (
    <div class="flex flex-col gap-4">
      <div class="card bg-base-100 shadow-sm">
        <div class="card-body gap-3">
          <h2 class="card-title">How to play</h2>
          <ul class="list-disc space-y-1 pl-5 text-sm text-base-content/80">
            <li>A random song from someone's library starts on everyone's Spotify device.</li>
            <li>
              Select <b>everyone</b> you think has the song saved (liked, saved album or own playlist) — yourself included.
            </li>
            <li>
              +{view.settings.correctPoints} per correct person, −{view.settings.wrongPoints} per wrong one. No vote = 0.
              Votes stay hidden until the time is up.
            </li>
          </ul>
        </div>
      </div>
      <SettingsCard view={view} isHost={isHost} send={send} />
      <div class="card bg-base-100 shadow-sm">
        <div class="card-body flex-row flex-wrap items-center gap-4">
          <div class="flex-1 text-sm">
            <div>
              <b>{ready.length}</b> of {view.players.length} libraries ready · <b>{view.poolSize.toLocaleString()}</b> unique
              songs in the pool
            </div>
            {loading.length > 0 && (
              <div class="text-base-content/60">Still loading: {loading.map((p) => p.name).join(', ')} (they join the pool when done)</div>
            )}
          </div>
          {isHost ? (
            <button class="btn btn-primary btn-lg" disabled={!ready.length} onClick={() => send({ t: 'start' })}>
              Start game
            </button>
          ) : (
            <span class="text-sm text-base-content/60">Waiting for the host to start…</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── track card ─────────────────────────────

function TrackCard({ track, children }: { track: TrackInfo; children?: ComponentChildren }) {
  return (
    <div class="flex items-center gap-4">
      {track.image ? (
        <img src={track.image} alt="" class="size-24 shrink-0 rounded-box object-cover shadow sm:size-32" />
      ) : (
        <div class="flex size-24 shrink-0 items-center justify-center rounded-box bg-base-300 sm:size-32">
          <IconMusic class="size-10 opacity-40" />
        </div>
      )}
      <div class="min-w-0 flex-1">
        <div class="truncate text-xl font-bold sm:text-2xl" title={track.name}>
          {track.name}
        </div>
        <div class="truncate text-base-content/70">{track.artists.join(', ')}</div>
        <div class="truncate text-sm text-base-content/50">{track.album}</div>
        {children}
      </div>
    </div>
  );
}

// ───────────────────────────── voting ─────────────────────────────

function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

function roundLabel(view: LobbyView, n: number) {
  return view.settings.mode === 'rounds' ? `Round ${n} / ${view.settings.rounds}` : `Round ${n} · first to ${view.settings.targetScore}`;
}

export function VotingPanel({ view, isHost, send, clockOffset }: PanelProps & { clockOffset: number }) {
  const r = view.round!;
  const [selected, setSelected] = useState<string[]>(r.myVote);
  useEffect(() => setSelected(r.myVote), [r.number]);
  const now = useNow();
  const total = view.settings.voteSeconds * 1000;
  const left = Math.max(0, r.endsAt - (now + clockOffset));
  const seconds = Math.ceil(left / 1000);
  const connected = view.players.filter((p) => p.connected);

  const toggle = (id: string) => {
    if (r.myLocked) return;
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    send({ t: 'vote', targets: next });
  };

  return (
    <div class="card bg-base-100 shadow-sm">
      <div class="card-body gap-5">
        <div class="flex items-center justify-between gap-2">
          <span class="badge badge-ghost">{roundLabel(view, r.number)}</span>
          <span class={`font-mono text-2xl font-bold tabular-nums ${seconds <= 5 ? 'text-error' : ''}`}>{seconds}s</span>
        </div>
        <progress class={`progress w-full ${seconds <= 5 ? 'progress-error' : 'progress-primary'}`} value={left} max={total} />
        <TrackCard track={r.track} />

        <div>
          <h3 class="mb-1 font-semibold">Who has this song?</h3>
          <p class="mb-3 text-sm text-base-content/60">Select everyone you think has it saved. You can include yourself.</p>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {view.players.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button
                  key={p.id}
                  class={`btn h-auto justify-start gap-2 py-2 ${on ? 'btn-primary' : 'btn-outline'} ${!p.connected ? 'opacity-60' : ''}`}
                  disabled={r.myLocked}
                  onClick={() => toggle(p.id)}
                  aria-pressed={on}
                >
                  <Avatar name={p.name} src={p.avatar} size="size-7" />
                  <span class="truncate">{p.name}</span>
                  {on && <IconCheck class="ml-auto size-4" />}
                </button>
              );
            })}
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <button class="btn btn-success" disabled={r.myLocked} onClick={() => send({ t: 'lock' })}>
            {r.myLocked ? (
              <>
                <IconCheck class="size-4" /> Locked in
              </>
            ) : selected.length ? (
              `Lock in ${selected.length} pick${selected.length > 1 ? 's' : ''}`
            ) : (
              'Lock in (no vote)'
            )}
          </button>
          <span class="text-sm text-base-content/60">
            {r.locked.length} / {connected.length} locked in
          </span>
          <div class="flex-1" />
          {isHost && (
            <button class="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip_wait' })}>
              End voting now
            </button>
          )}
        </div>
        {!r.myLocked && <p class="-mt-2 text-xs text-base-content/50">Your selection counts when the time runs out, even without locking in.</p>}
      </div>
    </div>
  );
}

// ───────────────────────────── reveal ─────────────────────────────

export function RevealPanel({ view, isHost, send }: PanelProps) {
  const r = view.round!;
  const rev = r.reveal!;
  const owners = new Set(rev.owners.map((o) => o.id));
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone who left';
  const meWaiting = r.waitingFor.includes(view.you);
  const voters = view.players
    .map((p) => ({ p, picks: rev.votes[p.id] ?? [], delta: rev.deltas[p.id] ?? 0 }))
    .sort((a, b) => b.delta - a.delta);

  return (
    <div class="card bg-base-100 shadow-sm">
      <div class="card-body gap-5">
        <span class="badge badge-ghost">{roundLabel(view, r.number)} · Results</span>
        <TrackCard track={r.track} />

        <div>
          <h3 class="mb-2 font-semibold">Saved by</h3>
          {rev.owners.length ? (
            <div class="flex flex-col gap-2">
              {rev.owners.map((o) => {
                const p = view.players.find((x) => x.id === o.id);
                return (
                  <div key={o.id} class="flex items-start gap-3 rounded-box bg-success/10 p-2">
                    <Avatar name={p?.name ?? '?'} src={p?.avatar} size="size-8" />
                    <div class="min-w-0">
                      <div class="font-medium">{name(o.id)}</div>
                      <div class="text-xs text-base-content/60">{o.sources.join(' · ')}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p class="text-sm text-base-content/60">Nobody who is still in the lobby.</p>
          )}
        </div>

        <div class="overflow-x-auto">
          <table class="table table-sm">
            <thead>
              <tr>
                <th>Player</th>
                <th>Guessed</th>
                <th class="text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {voters.map(({ p, picks, delta }) => (
                <tr key={p.id}>
                  <td class="font-medium">{p.name}</td>
                  <td>
                    {picks.length ? (
                      <div class="flex flex-wrap gap-1">
                        {picks.map((id) => (
                          <span key={id} class={`badge badge-sm gap-1 ${owners.has(id) ? 'badge-success' : 'badge-error'}`}>
                            {owners.has(id) ? <IconCheck class="size-3" /> : <IconX class="size-3" />}
                            {name(id)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span class="text-base-content/40">no vote</span>
                    )}
                  </td>
                  <td class={`text-right font-mono font-semibold ${delta > 0 ? 'text-success' : delta < 0 ? 'text-error' : 'text-base-content/50'}`}>
                    {delta > 0 ? `+${delta}` : delta}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <button class="btn btn-primary" disabled={!meWaiting} onClick={() => send({ t: 'continue' })}>
            {meWaiting ? 'Continue' : 'Waiting for others…'}
          </button>
          {r.waitingFor.length > 0 && (
            <span class="text-sm text-base-content/60">Waiting for: {r.waitingFor.map(name).join(', ')}</span>
          )}
          <div class="flex-1" />
          {isHost && r.waitingFor.length > 0 && (
            <button class="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip_wait' })}>
              Skip waiting
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── finished ─────────────────────────────

export function FinishedPanel({ view, isHost, send }: PanelProps) {
  const ranking = [...view.players].sort((a, b) => b.score - a.score);
  const medals = ['🥇', '🥈', '🥉'];
  let rank = 0;
  return (
    <div class="flex flex-col gap-4">
      <div class="card bg-base-100 shadow-sm">
        <div class="card-body items-center gap-4 text-center">
          <h2 class="text-3xl font-extrabold">Game over</h2>
          {view.endReason && <p class="text-sm text-base-content/60">{view.endReason}</p>}
          <ol class="flex w-full max-w-md flex-col gap-2">
            {ranking.map((p, i) => {
              if (i === 0 || p.score !== ranking[i - 1].score) rank = i;
              return (
                <li key={p.id} class={`flex items-center gap-3 rounded-box p-2 ${rank === 0 ? 'bg-warning/15' : 'bg-base-200'}`}>
                  <span class="w-8 text-center text-xl">{medals[rank] ?? `${rank + 1}.`}</span>
                  <Avatar name={p.name} src={p.avatar} size="size-8" />
                  <span class="flex-1 truncate text-left font-medium">{p.name}</span>
                  <span class="font-mono text-lg font-bold">{p.score}</span>
                </li>
              );
            })}
          </ol>
          {isHost ? (
            <div class="flex flex-wrap justify-center gap-2">
              <button class="btn btn-primary" onClick={() => send({ t: 'start' })}>
                Play again
              </button>
              <button class="btn" onClick={() => send({ t: 'to_lobby' })}>
                Back to lobby
              </button>
            </div>
          ) : (
            <span class="text-sm text-base-content/60">Waiting for the host…</span>
          )}
        </div>
      </div>
      <SettingsCard view={view} isHost={isHost} send={send} />
    </div>
  );
}
