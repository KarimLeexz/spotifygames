export const palettes = ['moss', 'midnight', 'cherry', 'mixtape', 'espresso', 'mono'] as const;
type Palette = (typeof palettes)[number];
export type Theme = { palette: Palette; mode: 'light' | 'dark' };

// index.html validates and applies the saved choice before the first paint.
export function currentTheme(): Theme {
  const [palette, mode] = (document.documentElement.dataset.theme ?? '').split('-');
  return {
    palette: palettes.find((id) => id === palette) ?? 'moss',
    mode: mode === 'light' ? 'light' : 'dark',
  };
}

export function previewTheme({ palette, mode }: Theme) {
  document.documentElement.dataset.theme = `${palette}-${mode}`;
}

export function saveTheme(theme: Theme) {

  try {
    localStorage.setItem('sg.palette', theme.palette);
    localStorage.setItem('sg.theme', theme.mode);
  } catch {
    // The selection still works when storage is disabled.
  }
}
