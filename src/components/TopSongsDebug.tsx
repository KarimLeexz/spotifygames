/**
 * TEMPORARY debug view: shows a player's Spotify top tracks (4 weeks / 6 months / 1 year).
 * To remove: delete this file and the `TopSongsDialog` / `onShowTop` usages in Lobby.tsx and PlayerList.tsx,
 * plus `peek_top` / `top_tracks` in shared/protocol.ts, worker/src/lobby.ts and src/net/lobbyClient.ts.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PublicPlayer, TopRanks, TopTrack } from '../../shared/protocol';

const RANGES: { key: keyof TopRanks; label: string }[] = [
  { key: 's', label: '4 weeks' },
  { key: 'm', label: '6 months' },
  { key: 'l', label: '1 year' },
];

export function TopSongsDialog({
  player,
  tracks,
  onClose,
}: {
  player: PublicPlayer;
  /** undefined while loading */
  tracks?: TopTrack[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<keyof TopRanks>('s');
  useEffect(() => ref.current?.showModal(), []);

  const list = (tracks ?? []).filter((t) => t.ranks[range]).sort((a, b) => a.ranks[range]! - b.ranks[range]!);
  const counts = Object.fromEntries(RANGES.map((r) => [r.key, (tracks ?? []).filter((t) => t.ranks[r.key]).length]));

  return (
    <dialog ref={ref} class="modal" onClose={onClose}>
      <div class="modal-box flex max-h-[85vh] max-w-2xl flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="type-wide text-lg">Top songs of {player.name}</h3>
          <span class="badge badge-ghost badge-sm">debug</span>
        </div>
        <div role="tablist" class="tabs tabs-box w-fit">
          {RANGES.map((r) => (
            <button key={r.key} role="tab" class={`tab ${range === r.key ? 'tab-active' : ''}`} onClick={() => setRange(r.key)}>
              {r.label}
              <span class="badge badge-sm ml-1">{counts[r.key]}</span>
            </button>
          ))}
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          {!tracks ? (
            <div class="flex justify-center py-10">
              <span class="loading loading-spinner" />
            </div>
          ) : list.length === 0 ? (
            <p class="py-10 text-center text-sm text-base-content/70">
              {tracks.length === 0
                ? `No top songs from ${player.name}. They may need to reload the page and reconnect Spotify.`
                : 'No songs in this time range.'}
            </p>
          ) : (
            <ul class="list">
              {list.map((t) => (
                <li key={t.id} class="list-row items-center px-1 py-1.5">
                  <span class="w-6 text-right font-mono text-sm text-base-content/70">{t.ranks[range]}</span>
                  {t.image ? (
                    <img src={t.image} alt="" class="size-10 rounded object-cover" loading="lazy" />
                  ) : (
                    <div class="size-10 rounded bg-base-300" />
                  )}
                  <div class="min-w-0">
                    <div class="truncate text-sm font-medium">{t.name}</div>
                    <div class="truncate text-xs text-base-content/70">
                      {t.artists.join(', ')} · {t.album}
                    </div>
                  </div>
                  <div class="flex gap-1">
                    {RANGES.filter((r) => r.key !== range && t.ranks[r.key]).map((r) => (
                      <span key={r.key} class="badge badge-ghost badge-xs" title={`#${t.ranks[r.key]} in ${r.label}`}>
                        {r.label} #{t.ranks[r.key]}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div class="modal-action mt-0">
          <form method="dialog">
            <button class="btn">Close</button>
          </form>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button aria-label="Close">close</button>
      </form>
    </dialog>
  );
}
