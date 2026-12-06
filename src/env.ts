/** Base URL of the Cloudflare worker (lobby + access registry). */
export const SERVER_URL = ((import.meta.env.VITE_SERVER_URL as string | undefined) || 'http://127.0.0.1:8787').replace(/\/$/, '');
export const WS_URL = SERVER_URL.replace(/^http/, 'ws');

/** Absolute URL of the app root, e.g. https://karimleexz.github.io/spotifygames/ */
export const APP_URL = new URL(import.meta.env.BASE_URL, location.origin).href;

/** Spotify redirect URI; must be registered in every Spotify app. */
export const REDIRECT_URI = new URL('callback', APP_URL).href;
