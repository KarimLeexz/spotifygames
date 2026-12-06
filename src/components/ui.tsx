import type { ComponentChildren, JSX } from 'preact';
import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useRef, useState } from 'preact/hooks';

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
export const IconHeart = svg('M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z');
export const IconDisc = svg(
  <>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="2" />
  </>,
);
export const IconList = svg('M3 6h13M3 12h13M3 18h9M19 15v6M16 18h6');
export const IconExternal = svg('M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6');

// ───────────────────────────── theme ─────────────────────────────

const THEMES = { dark: 'sunset', light: 'cupcake' } as const;

export function ThemeToggle() {
  const [mode, setMode] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === THEMES.light ? 'light' : 'dark',
  );
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', THEMES[mode]);
    try {
      localStorage.setItem('sg.theme', mode);
    } catch {
      /* ignore */
    }
  }, [mode]);
  return (
    <label class="btn btn-ghost btn-circle swap swap-rotate" title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
      <input
        type="checkbox"
        aria-label="Light mode"
        checked={mode === 'light'}
        onChange={(e) => setMode(e.currentTarget.checked ? 'light' : 'dark')}
      />
      <IconSun class="swap-on size-5" />
      <IconMoon class="swap-off size-5" />
    </label>
  );
}

// ───────────────────────────── avatar ─────────────────────────────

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
  const initials = name
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div
      class={`avatar ${src && !broken ? '' : 'avatar-placeholder'} ${online === true ? 'avatar-online' : online === false ? 'avatar-offline' : ''} ${dim ? 'opacity-40' : ''}`}
    >
      <div class={`${size} rounded-full bg-neutral text-neutral-content`}>
        {src && !broken ? (
          <img src={src} alt="" referrerpolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          <span class="text-xs font-semibold">{initials || '?'}</span>
        )}
      </div>
    </div>
  );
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
          <div key={t.id} role="alert" class={`alert ${cls[t.kind]} max-w-sm whitespace-normal shadow-lg`}>
            <span>{t.text}</span>
            <button class="btn btn-ghost btn-xs btn-circle" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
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
        <h3 class="text-lg font-bold">{opts?.title}</h3>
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

export function CopyButton({ text, label, class: cls = 'btn btn-sm' }: { text: string; label?: string; class?: string }) {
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
    <button type="button" class={cls} onClick={copy} title="Copy to clipboard">
      {done ? <IconCheck class="size-4" /> : <IconCopy class="size-4" />}
      {label && <span>{done ? 'Copied' : label}</span>}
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
