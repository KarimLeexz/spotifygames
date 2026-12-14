import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { NAME_MAX_LEN, type LabelChoice, type LobbyView, type PublicPlayer } from '../../shared/protocol';
import {
  IconCheck, IconX, LABEL_HUES, playerInitials, playerLabel,
  SideEyeMark, SleeveStack, usePlayerLabel, type PlayerLabel,
} from './ui';

const colors = ['Rose', 'Peach', 'Amber', 'Lime', 'Mint', 'Turquoise', 'Sky', 'Blue', 'Violet', 'Pink'];
const patterns = ['Dots', 'Stripes', 'Rings', 'Split', 'Checks'];

export function PlayerCover({ name, label, index, status }: {
  name: string;
  label: PlayerLabel;
  index?: number;
  status?: string;
}) {
  const initials = playerInitials(name);
  return (
    <div class={`player-cover player-label pat-${label.pattern}`} style={{ '--pl-h': label.hue }}>
      {index !== undefined && (
        <div class="flex items-center justify-between text-[max(8px,4.7cqw)] font-bold tracking-wider">
          SE–{String(index + 1).padStart(3, '0')}
          <SideEyeMark class="w-[22%]" />
        </div>
      )}
      <strong class={`type-display -skew-x-6 text-center ${Array.from(initials).length > 1 ? 'text-[35cqw]' : 'text-[66cqw]'}`}>
        {initials}
      </strong>
      {status && (
        <div class="flex items-baseline justify-between gap-1 border-t-[1.5px] pt-[2%]">
          <b class="type-wide truncate text-[max(12px,7.5cqw)]">{name}</b>
          <span class="shrink-0 text-[max(10px,5.5cqw)] font-bold">{status}</span>
        </div>
      )}
    </div>
  );
}

/** Compact lists keep the whole portrait inside a frame printed like the sleeve. */
export function CoverAvatar({ player, size = 'size-7' }: { player: PublicPlayer; size?: string }) {
  const label = usePlayerLabel(player.name);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const photo = player.avatar && player.avatar !== failedPhoto ? player.avatar : undefined;
  return (
    <div class={`cover-avatar ${size}`} aria-hidden="true" title={player.name}>
      {photo ? (
        <div class={`player-label pat-${label.pattern} grid size-full place-items-center rounded-sm`} style={{ '--pl-h': label.hue }}>
          <img
            key={photo}
            class="size-4/5 rounded-full object-cover ring-1 ring-black/25"
            src={photo}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailedPhoto(photo)}
          />
        </div>
      ) : (
        <PlayerCover name={player.name} label={label} />
      )}
    </div>
  );
}

/** Leave space for the record so names stay put when a pick changes. */
export function PickRecord({ player, selected }: { player: PublicPlayer; selected: boolean }) {
  const label = usePlayerLabel(player.name);
  return (
    <div class={`player-record pick-record ${selected ? 'is-out' : ''}`} aria-hidden="true">
      <SleeveStack size="var(--record-size)" peek={0.64} owners={[label]} labelPhoto={player.avatar}>
        <PlayerCover name={player.name} label={label} />
      </SleeveStack>
    </div>
  );
}

export function PlayerRecord({ player, index, label, preview = false }: {
  player: PublicPlayer;
  index: number;
  label: PlayerLabel;
  preview?: boolean;
}) {
  const count = player.total.toLocaleString();
  const status = !player.connected ? 'Offline' : player.library === 'ready' ? `${count} ${player.total === 1 ? 'song' : 'songs'}`
    : player.library === 'error' ? 'Unavailable' : 'Loading…';
  return (
    <div class="player-record" aria-hidden="true" title={player.name}>
      <SleeveStack size="var(--record-size)" peek={0.84} owners={[label]} labelPhoto={player.avatar}>
        <PlayerCover name={player.name} index={index} label={label} status={preview ? status : undefined} />
      </SleeveStack>
    </div>
  );
}

/** Mount outside the scrollable player list. Changes stay local until Save. */
export function useCoverEditor(
  view: LobbyView | null,
  onLabel: (choice: LabelChoice) => void,
  onRename: (name: string) => void,
  initiallyOpen = false,
) {
  const [editing, setEditing] = useState<'cover' | 'name' | null>(initiallyOpen ? 'cover' : null);
  const index = view?.players.findIndex((p) => p.id === view.you) ?? -1;
  const available = view?.phase === 'lobby' && index >= 0;
  useEffect(() => {
    if (!available) setEditing(null);
  }, [available]);
  return {
    open: setEditing,
    dialog: editing && available && (
      <CoverEditor
        view={view} index={index} focusName={editing === 'name'}
        onLabel={onLabel} onRename={onRename} onClose={() => setEditing(null)}
      />
    ),
  };
}

function CoverEditor({ view, index, focusName, onLabel, onRename, onClose }: {
  view: LobbyView;
  index: number;
  focusName: boolean;
  onLabel: (choice: LabelChoice) => void;
  onRename: (name: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const player = view.players[index];
  const currentLabel = playerLabel(player.name, view.players);
  const [draft, setDraft] = useState(currentLabel);
  const [name, setName] = useState(player.name);
  const displayName = name.replace(/\s+/g, ' ').trim();
  useLayoutEffect(() => {
    dialog.current?.showModal();
    if (focusName) {
      nameInput.current?.focus();
      nameInput.current?.select();
    }
  }, [focusName]);
  const close = () => dialog.current?.close();
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    if (!displayName) return;
    if (displayName !== player.name) onRename(displayName);
    if (draft.hue !== currentLabel.hue || draft.pattern !== currentLabel.pattern) {
      onLabel({ hue: LABEL_HUES.indexOf(draft.hue), pattern: draft.pattern });
    }
    close();
  };
  return (
    <dialog ref={dialog} class="modal" aria-labelledby="cover-title" onClose={onClose}>
      <form class="modal-box max-w-sm p-5 sm:p-6" onSubmit={save}>
        <div class="flex items-center justify-between">
          <h2 id="cover-title" class="type-wide text-xl">Your cover</h2>
          <button type="button" class="btn btn-circle btn-sm btn-ghost" aria-label="Close" onClick={close}><IconX /></button>
        </div>
        <div class="cover-preview">
          <PlayerRecord player={{ ...player, name: displayName }} index={index} label={draft} preview />
        </div>
        <label class="block text-sm font-semibold">
          Display name
          <input
            ref={nameInput}
            class="input mt-2 w-full text-base font-normal"
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
            maxLength={NAME_MAX_LEN}
            autoComplete="off"
            required
          />
        </label>
        {(['Color', 'Pattern'] as const).map((kind) => (
          <fieldset key={kind} class="mt-4">
            <legend class="mb-2 text-sm font-semibold">{kind}</legend>
            <div class="grid grid-cols-5 justify-items-center gap-y-3">
              {(kind === 'Color' ? colors : patterns).map((name, i) => {
                const hue = kind === 'Color' ? LABEL_HUES[i] : draft.hue;
                const pattern = kind === 'Color' ? draft.pattern : i;
                const selected = hue === draft.hue && pattern === draft.pattern;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    title={name}
                    aria-pressed={selected}
                    class={`cover-swatch player-label ${kind === 'Color' ? 'rounded-full' : `rounded-lg pat-${pattern}`}`}
                    style={{ '--pl-h': hue }}
                    onClick={() => setDraft({ hue, pattern })}
                  >
                    {selected && <IconCheck class="size-5" />}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div class="mt-6 flex gap-3">
          <button type="button" class="btn btn-ghost" onClick={close}>Cancel</button>
          <button type="submit" class="btn btn-primary flex-1" disabled={!displayName}>Save changes</button>
        </div>
      </form>
      <form method="dialog" class="modal-backdrop"><button aria-label="Dismiss">close</button></form>
    </dialog>
  );
}
