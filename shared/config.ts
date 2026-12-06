/**
 * Spotify apps ("slots") from your own Spotify developer account.
 *
 * Every Development Mode app can have at most 5 registered users. Add more
 * apps here to support more friends (Spotify allows up to 25 apps per account).
 * Each app needs BOTH redirect URIs registered in the Spotify dashboard:
 *   - https://karimleexz.github.io/spotifygames/callback
 *   - http://127.0.0.1:5173/callback
 *
 * Client IDs are public (they are sent to the browser anyway), so they can live in the repo.
 */
export interface BuiltInApp {
  clientId: string;
  label: string;
  /** Number of users Spotify allows on this app (Development Mode: 5). */
  capacity: number;
}

export const BUILT_IN_APPS: BuiltInApp[] = [
  { clientId: '9b7f9ac26d864fc085f478a51b87acef', label: 'App 1', capacity: 5 },
  // { clientId: '...', label: 'App 2', capacity: 5 },
  // { clientId: '...', label: 'App 3', capacity: 5 },
  // { clientId: '...', label: 'App 4', capacity: 5 },
  // { clientId: '...', label: 'App 5', capacity: 5 },
];

export const MAX_PLAYERS = 20;
export const MAX_TRACKS_PER_PLAYER = 25000;
