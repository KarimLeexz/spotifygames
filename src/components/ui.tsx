import type { ComponentChildren, JSX } from 'preact';
import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { defaultLabel, LABEL_PATTERN_COUNT, type LabelChoice } from '../../shared/protocol';
import { currentTheme, palettes, previewTheme, saveTheme, type Theme } from '../theme';
import eyes from '../side-eye.svg?no-inline';

// ───────────────────────────── icons ─────────────────────────────

type IconProps = { class?: string };
const svg = (d: string | JSX.Element, viewBox = '0 0 24 24') =>
  function Icon({ class: cls = 'size-5' }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class={cls}
        aria-hidden="true"
      >
        {typeof d === 'string' ? <path d={d} /> : d}
      </svg>
    );
  };

export const IconSun = svg(
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </>,
);
export const IconMoon = svg('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z');
export const IconCopy = svg(
  <>
    <rect width="14" height="14" x="8" y="8" rx="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </>,
);
export const IconCheck = svg('M20 6 9 17l-5-5');
export const IconX = svg('M18 6 6 18M6 6l12 12');
export const IconRefresh = svg('M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5');
export const IconCrown = svg('M2 18h20M3 8l4 4 5-7 5 7 4-4-2 10H5L3 8Z');
export const IconMusic = svg(
  <>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </>,
);
export const IconLogout = svg('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9');
export const IconSettings = svg(
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const IconPlay = svg('M6 3l14 9-14 9V3Z');
export const IconEdit = svg('M14 5l5 5M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16Z');
export const IconHeart = svg('M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z');
export const IconDisc = svg(
  <>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="2" />
  </>,
);
export const IconTrend = svg('M22 7l-8.5 8.5-5-5L2 17M16 7h6v6');
export const IconList = svg('M3 6h13M3 12h13M3 18h9M19 15v6M16 18h6');
export const IconSpeaker = svg('M11 5 6 9H2v6h4l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7');
export const IconSpeakerX = svg('M11 5 6 9H2v6h4l5 4V5ZM22 9l-6 6M16 9l6 6');
export const IconWifiOff = svg('M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M2 2l20 20');
export const IconExternal = svg('M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6');

// ───────────────────────────── record ─────────────────────────────

export function SideEyeMark({ class: cls = 'w-11' }: IconProps) {
  return (
    <svg viewBox="0 0 202 124" class={cls} style={{ color: 'var(--sleeve)' }} aria-hidden="true">
      <use href={`${eyes}#eye`} x="52" y="62" />
      <use href={`${eyes}#eye`} x="150" y="62" />
    </svg>
  );
}

/** The house sleeve doubles as artwork for tracks without a cover. */
export function HouseSleeve({ children }: { children?: ComponentChildren }) {
  return (
    <div class="house-sleeve" aria-hidden="true">
      <svg viewBox="0 0 360 360" fill="currentColor">
        <g font-size="12" font-weight="800" letter-spacing="1">
          <text x="21" y="30">SE–001</text>
          <text x="307" y="30" text-anchor="end">STEREO</text>
          <g fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="321" cy="25" r="7" />
            <circle cx="331" cy="25" r="7" />
          </g>
        </g>
        <g fill="none" stroke-width="18">
          <path d="M-10 87 C80 87 70 200 170 200 S280 87 370 87" stroke="currentColor" />
          <path d="M-10 110 C80 110 70 223 170 223 S280 110 370 110" stroke="var(--stripe)" />
          <path d="M-10 133 C80 133 70 246 170 246 S280 133 370 133" stroke="#eef3e8" />
        </g>
        <text class="type-display" x="53" y="321" font-size="82" textLength="317" lengthAdjust="spacingAndGlyphs" transform="skewX(-6)">Side Eye</text>
      </svg>
      <div class="absolute top-[15%] left-[14%] w-[72%] -rotate-6">
        {children ?? <SideEyeMark class="w-full" />}
      </div>
    </div>
  );
}

/**
 * A square record sleeve with a vinyl disc sticking out to the right.
 * `peek` is how far the disc is out (fraction of the sleeve), `fromPeek` animates it from there on mount.
 */
export function SleeveStack({
  size,
  peek,
  fromPeek,
  spinning,
  owners,
  labelPhoto,
  children,
  class: cls = '',
}: {
  size: string;
  peek: number;
  fromPeek?: number;
  spinning?: boolean;
  /** Labels of the song's owners: the record's label turns into theirs (split when several). */
  owners?: PlayerLabel[];
  labelPhoto?: string;
  children: ComponentChildren;
  class?: string;
}) {
  let labelClass = 'vinyl-label';
  let labelStyle: string | undefined;
  if (owners?.length === 1) {
    labelClass += ` is-owned player-label pat-${owners[0].pattern}`;
    labelStyle = `--pl-h: ${owners[0].hue}`;
  } else if (owners?.length) {
    const step = 100 / owners.length;
    const stops = owners.map((o, i) => `oklch(0.8 0.11 ${o.hue}) ${i * step}% ${(i + 1) * step}%`);
    labelClass += ' is-owned';
    labelStyle = `background: conic-gradient(from -90deg, ${stops.join(', ')})`;
  }
  return (
    <div class={`sleeve-stack ${cls}`} style={{ '--s': size, '--peek': String(peek), '--from-peek': String(fromPeek ?? peek) }}>
      <div class={`vinyl ${spinning ? 'is-spinning' : ''} ${fromPeek !== undefined ? 'slide' : ''}`} aria-hidden="true">
        <div class={labelClass} style={labelStyle} />
        {labelPhoto && (
          <img
            key={labelPhoto}
            class="vinyl-photo"
            src={labelPhoto}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => { e.currentTarget.hidden = true; }}
          />
        )}
      </div>
      <div class="sleeve">{children}</div>
    </div>
  );
}

// ───────────────────────────── theme ─────────────────────────────

const IconPalette = svg(
  <>
    <path d="M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-3a2 2 0 0 0-1.6 3.2A1.75 1.75 0 0 1 12 22Z" />
    <path d="M6.5 12h.1M9 7.5h.1M14 7h.1M17.5 11h.1" stroke-width="2.8" />
  </>,
);

export function AppearancePicker() {
  const [theme, setTheme] = useState(currentTheme);
  const [hover, setHover] = useState<Theme['palette'] | null>(null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (hover && open) {
      previewTheme({ ...theme, palette: hover });
      return () => previewTheme(theme);
    }
    previewTheme(theme);
  }, [theme, hover, open]);

  const close = () => {
    setHover(null);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const choose = (next: Theme) => {
    setHover(null);
    setTheme(next);
    saveTheme(next);
  };

  return (
    <div ref={root} class="relative">
      <button ref={trigger} class="btn btn-ghost btn-circle" title="Appearance" aria-label="Appearance"
        aria-expanded={open} onClick={() => open ? close() : setOpen(true)}>
        <IconPalette />
      </button>
      {open && (
        <section aria-label="Appearance" class="absolute right-0 z-40 mt-2 max-h-[calc(100dvh-5rem)] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-box bg-base-100 p-3 shadow-xl">
          <div class="mb-2 flex items-center justify-between border-b border-base-300 px-2 pt-1 pb-3">
            <h2 class="type-wide">Appearance</h2>
            <label class="toggle toggle-xl text-primary" title={theme.mode === 'dark' ? 'Light mode' : 'Dark mode'}>
              <input type="checkbox" role="switch" aria-label="Dark mode" checked={theme.mode === 'dark'}
                onChange={(event) => choose({ ...theme, mode: event.currentTarget.checked ? 'dark' : 'light' })} />
              <IconSun class="w-auto" />
              <IconMoon class="w-auto" />
            </label>
          </div>
          <div role="group" aria-label="Theme">
            {palettes.map((palette) => (
              <button key={palette} aria-pressed={theme.palette === palette}
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm font-semibold capitalize hover:bg-base-200 focus-visible:-outline-offset-2"
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHover(palette);
                }}
                onPointerLeave={() => setHover(null)}
                onClick={() => choose({ ...theme, palette })}>
                <span aria-hidden="true" class="theme-disc" data-theme={`${palette}-${theme.mode}`} />
                {palette}
                {theme.palette === palette && <IconCheck class="ml-auto size-5 text-primary" />}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ───────────────────────────── avatar ─────────────────────────────

export function playerInitials(name: string) {
  const letters = name.split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '').join('');
  return Array.from(letters.toUpperCase()).slice(0, 2).join('') || '?';
}

export function Avatar({
  name,
  src,
  size = 'size-9',
  dim,
  online,
}: {
  name: string;
  src?: string;
  size?: string;
  dim?: boolean;
  /** Shows a green/grey presence dot. */
  online?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const photo = src && !broken;
  const label = usePlayerLabel(name);
  return (
    <div
      class={`avatar ${photo ? '' : 'avatar-placeholder'} ${online === true ? 'avatar-online' : online === false ? 'avatar-offline' : ''} ${dim ? 'opacity-40' : ''}`}
      style={`--pl-h: ${label.hue}`}
    >
      <div class={`${size} player-label rounded-full ${photo ? 'has-photo' : `pat-${label.pattern}`}`}>
        {photo ? (
          <img src={src} alt="" referrerpolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          <span class="player-initials">{playerInitials(name)}</span>
        )}
      </div>
    </div>
  );
}

/** Hues of the record labels; a LabelChoice stores an index into this list. */
export const LABEL_HUES = [5, 35, 70, 105, 150, 190, 225, 265, 300, 335];
const LABEL_PATTERNS = LABEL_PATTERN_COUNT;

/** The lobby's players in join order, with the label each one picked (if any). */
export type RosterEntry = { name: string; label?: LabelChoice };

/** Inside a lobby, labels without a choice follow the join order so neighbours differ. */
export const PlayerOrderContext = createContext<readonly RosterEntry[]>([]);

export type PlayerLabel = { hue: number; pattern: number };

/** Each player gets their own record label: a hue and a print pattern. */
export function usePlayerLabel(name: string): PlayerLabel {
  return playerLabel(name, useContext(PlayerOrderContext));
}

export function printLabel(choice: LabelChoice): PlayerLabel {
  return { hue: LABEL_HUES[choice.hue], pattern: choice.pattern };
}

export function playerLabel(name: string, roster: readonly RosterEntry[] = []): PlayerLabel {
  const i = roster.findIndex((r) => r.name === name);
  if (i >= 0) return printLabel(roster[i].label ?? defaultLabel(i));
  let h = 2166136261;
  for (const ch of name.toLowerCase()) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  h >>>= 0;
  return { hue: LABEL_HUES[h % LABEL_HUES.length], pattern: Math.floor(h / LABEL_HUES.length) % LABEL_PATTERNS };
}

// ───────────────────────────── toasts ─────────────────────────────

type ToastKind = 'info' | 'success' | 'warning' | 'error';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.filter((x) => x.text !== text), { id, kind, text }].slice(-4));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 4000);
  }, []);
  const cls: Record<ToastKind, string> = {
    info: 'alert-info',
    success: 'alert-success',
    warning: 'alert-warning',
    error: 'alert-error',
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div class="toast toast-end toast-bottom z-50">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === 'error' || t.kind === 'warning' ? 'alert' : 'status'} class={`alert ${cls[t.kind]} max-w-sm whitespace-normal shadow-lg`}>
            <span>{t.text}</span>
            <button class="btn btn-ghost btn-xs btn-circle" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              <IconX class="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ───────────────────────────── confirm modal ─────────────────────────────

interface ConfirmOptions {
  title: string;
  text?: string;
  confirmLabel?: string;
  danger?: boolean;
}

/** DaisyUI modal replacement for window.confirm(). Render `dialog` somewhere in the component. */
export function useConfirm(): [JSX.Element, (opts: ConfirmOptions) => Promise<boolean>] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const close = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    ref.current?.close();
  };

  const ask = useCallback((o: ConfirmOptions) => {
    setOpts(o);
    // showModal after render so the dialog has its content
    setTimeout(() => ref.current?.showModal(), 0);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const dialog = (
    <dialog ref={ref} class="modal" onClose={() => close(false)}>
      <div class="modal-box">
        <h3 class="type-wide text-lg">{opts?.title}</h3>
        {opts?.text && <p class="py-3 text-base-content/70">{opts.text}</p>}
        <div class="modal-action">
          <button class="btn btn-ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button class={`btn ${opts?.danger ? 'btn-error' : 'btn-primary'}`} onClick={() => close(true)}>
            {opts?.confirmLabel ?? 'OK'}
          </button>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button aria-label="Close">close</button>
      </form>
    </dialog>
  );
  return [dialog, ask];
}

// ───────────────────────────── misc ─────────────────────────────

export function CopyButton({
  text,
  label,
  labelClass = '',
  class: cls = 'btn btn-sm',
}: {
  text: string;
  label?: string;
  labelClass?: string;
  class?: string;
}) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for browsers/contexts without the async clipboard API
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <button type="button" class={cls} onClick={copy} title="Copy to clipboard" aria-label={label}>
      {done ? <IconCheck class="size-4" /> : <IconCopy class="size-4" />}
      {label && <span class={labelClass}>{done ? 'Copied' : label}</span>}
    </button>
  );
}

export function SpotifyLogo({ class: cls = 'size-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" class={cls} fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-.99-.12-1.11-.6-.12-.48.12-.99.6-1.11 4.38-1.32 9.78-.66 13.5 1.62.36.18.54.78.21 1.17zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z" />
    </svg>
  );
}
