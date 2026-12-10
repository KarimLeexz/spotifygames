/** Dev-only: try out colour palettes. Not shown in production builds. */
import { useState } from 'preact/hooks';
import { applyTheme, currentTheme, PALETTES } from '../theme';

export function PalettePicker() {
  const [palette, setPalette] = useState(() => currentTheme().palette);
  const pick = (id: string) => {
    setPalette(id);
    applyTheme(id, currentTheme().mode);
    const url = new URL(location.href);
    url.searchParams.set('palette', id);
    history.replaceState(null, '', url);
  };
  return (
    <div class="fixed top-1/2 left-3 z-50 hidden min-[90rem]:flex -translate-y-1/2 flex-col gap-1 rounded-box border border-base-300 bg-base-100/90 p-1 shadow-xl backdrop-blur">
      {PALETTES.map((p) => (
        <button
          key={p.id}
          class={`btn btn-sm justify-start gap-1.5 ${palette === p.id ? 'btn-neutral' : 'btn-ghost'}`}
          onClick={() => pick(p.id)}
          aria-pressed={palette === p.id}
        >
          <span class="flex -space-x-1" aria-hidden="true">
            {p.swatch.map((c) => (
              <span key={c} class="size-3 rounded-full ring-1 ring-black/20" style={{ background: c }} />
            ))}
          </span>
          {p.name}
        </button>
      ))}
    </div>
  );
}
