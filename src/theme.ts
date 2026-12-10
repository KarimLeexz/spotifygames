/**
 * Theme = palette + mode, applied as `data-theme="<palette>-<mode>"` (themes are defined in themes.css).
 * index.html applies the stored theme before the app loads, so keep its default palette in sync.
 */

export type Mode = 'dark' | 'light';

/** Swatches: base, primary, secondary (dark variant). */
export const PALETTES = [
  { id: 'afterhours', name: 'Afterhours', swatch: ['#231b2e', '#ff6a9b', '#ffcb47'] },
  { id: 'mixtape', name: 'Mixtape', swatch: ['#232546', '#ff71ce', '#ffce5c'] },
  { id: 'darkroom', name: 'Darkroom', swatch: ['#261e1a', '#e8b4b8', '#7fb3b4'] },
  { id: 'synth', name: 'Synth', swatch: ['#1a1a2e', '#ff3d8b', '#3df0ff'] },
  { id: 'moss', name: 'Moss', swatch: ['#192a22', '#e3b04b', '#ff8f70'] },
  { id: 'riso', name: 'Riso', swatch: ['#ffffff', '#2a5bd7', '#ff48b0'] },
] as const;

export const DEFAULT_PALETTE = 'afterhours';

export function currentTheme(): { palette: string; mode: Mode } {
  const t = document.documentElement.getAttribute('data-theme') ?? '';
  const i = t.lastIndexOf('-');
  return {
    palette: i > 0 ? t.slice(0, i) : DEFAULT_PALETTE,
    mode: t.endsWith('-light') ? 'light' : 'dark',
  };
}

export function applyTheme(palette: string, mode: Mode) {
  document.documentElement.setAttribute('data-theme', `${palette}-${mode}`);
  try {
    localStorage.setItem('sg.theme', mode);
    localStorage.setItem('sg.palette', palette);
  } catch {
    /* ignore */
  }
}
