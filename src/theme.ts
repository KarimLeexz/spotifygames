/**
 * Theme = Moss in dark or light, applied as `data-theme="moss-<mode>"` (themes are defined in themes.css).
 * index.html applies the stored mode before the app loads, so keep the theme names in sync.
 */

export type Mode = 'dark' | 'light';

export function currentMode(): Mode {
  return document.documentElement.getAttribute('data-theme')?.endsWith('-light') ? 'light' : 'dark';
}

export function applyMode(mode: Mode) {
  document.documentElement.setAttribute('data-theme', `moss-${mode}`);
  try {
    localStorage.setItem('sg.theme', mode);
  } catch {
    /* ignore */
  }
}
