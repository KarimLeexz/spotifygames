# Whose Song?

Online party game for a group of friends: everyone connects Spotify, random songs from the
players' libraries play on everyone's own Spotify device, and you guess **who has the song saved**.

- Pool: liked songs, all tracks of saved albums, own + collaborative playlists
  (Spotify does not expose tracks of playlists you only follow).
- A round picks a random player, then a random song of theirs. Everyone who has the song counts.
- Single/album releases, remasters, radio edits and explicit/clean versions count as the same song.
  Remixes, live/acoustic/sped-up versions and versions with other featured artists don't.
- Multi-select votes: +3 per correct person, −1 per wrong one (configurable), hidden until time is up.
- The next round starts when everyone pressed **Continue** (offline players are skipped, host can skip).

## Architecture

| Part | Tech | Hosting |
|---|---|---|
| Website (`src/`) | Preact, Vite, Tailwind + DaisyUI | GitHub Pages |
| Lobby server (`worker/`) | Cloudflare Worker + Durable Objects (WebSockets) | Cloudflare (free plan) |
| Shared code (`shared/`) | Protocol types, song matching, app config | — |

Spotify login uses PKCE in the browser; no client secret is stored anywhere. Libraries only live in
memory of the lobby while it is running.

### Spotify apps

Development Mode apps allow only 5 registered users each. Built-in apps are listed in
[shared/config.ts](shared/config.ts). Friends can:

1. **Request access** on the website. The admin page (`?admin`) shows the request and which app it
   belongs to; add the user under *User Management* in the Spotify dashboard and press **Done**.
2. Or **use their own app** (the website shows a step-by-step guide).

Every app needs these redirect URIs:

- `https://karimleexz.github.io/spotifygames/callback`
- `http://127.0.0.1:5173/callback`

## Development

```sh
npm install
npm run dev        # website on http://127.0.0.1:5173 + worker on http://127.0.0.1:8787
npm test           # song matching tests
npm run typecheck
```

Local admin password: `worker/.dev.vars` → `ADMIN_PASSWORD="..."` (not committed).

## Deployment

1. Worker (once logged in with `npx wrangler login`):
   ```sh
   npx wrangler secret put ADMIN_PASSWORD --config worker/wrangler.toml
   npm run deploy:worker
   ```
2. Set the repository variable `SERVER_URL` to the worker URL (e.g. `https://spotifygames.<you>.workers.dev`).
3. Pushing to `main` builds and deploys the website to GitHub Pages
   (Settings → Pages → Source: GitHub Actions).
