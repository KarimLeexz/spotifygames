/**
 * Dev helper: fills a lobby with bot players that have fake libraries made of well-known songs,
 * vote randomly and press "Continue" automatically.
 *
 *   npm run bots -- <LOBBYCODE> [count] [serverUrl]
 *
 * Requires Node >= 22.18 (runs TypeScript directly).
 */
import { songKey } from '../shared/matching.ts';
import type { LobbyView, ServerMsg, TrackIn } from '../shared/protocol.ts';

const [codeArg, countArg, serverArg] = process.argv.slice(2);
if (!codeArg) {
  console.error('Usage: npm run bots -- <LOBBYCODE> [count=5] [serverUrl=http://127.0.0.1:8787]');
  process.exit(1);
}
const CODE = codeArg.toUpperCase();
const COUNT = Math.min(15, Math.max(1, Number(countArg) || 5));
const SERVER = (serverArg || 'http://127.0.0.1:8787').replace(/^http/, 'ws').replace(/\/$/, '');
const ORIGIN = 'http://127.0.0.1:5173';

// [spotify track id, title, artists, album]
const CATALOG: [string, string, string[], string][] = [
  ['0VjIjW4GlUZAMYd2vXMi3b', 'Blinding Lights', ['The Weeknd'], 'After Hours'],
  ['7MXVkk9YMctZqd1Srtv4MB', 'Starboy', ['The Weeknd', 'Daft Punk'], 'Starboy'],
  ['7qiZfU4dY1lWllzX7mPBI3', 'Shape of You', ['Ed Sheeran'], '÷ (Deluxe)'],
  ['39LLxExYz6ewLAcYrzQQyP', 'Levitating', ['Dua Lipa'], 'Future Nostalgia'],
  ['4Dvkj6JhhA12EX05fT7y2e', 'As It Was', ['Harry Styles'], "Harry's House"],
  ['2Fxmhks0bxGSBdJ92vM42m', 'bad guy', ['Billie Eilish'], 'WHEN WE ALL FALL ASLEEP, WHERE DO WE GO?'],
  ['0yLdNVWF3Srea0uzk55zFn', 'Flowers', ['Miley Cyrus'], 'Endless Summer Vacation'],
  ['2qSkIjg1o9h3YT9RAgYN75', 'Espresso', ['Sabrina Carpenter'], 'Espresso'],
  ['0V3wPSX9ygBnCm8psDIegu', 'Anti-Hero', ['Taylor Swift'], 'Midnights'],
  ['32OlwWuMpZ6b0aN2RZOeMS', 'Uptown Funk (feat. Bruno Mars)', ['Mark Ronson', 'Bruno Mars'], 'Uptown Special'],
  ['1Qrg8KqiBpW07V7PNxwwwL', 'Kill Bill', ['SZA'], 'SOS'],
  ['003vvx7Niy0yvhvHt4a68B', 'Mr. Brightside', ['The Killers'], 'Hot Fuss'],
  ['5FVd6KXrgO9B3JPmC8OPst', 'Do I Wanna Know?', ['Arctic Monkeys'], 'AM'],
  ['4u7EnebtmKWzUH433cf5Qv', 'Bohemian Rhapsody - Remastered 2011', ['Queen'], 'A Night At The Opera'],
  ['2WfaOiMkCvy7F5fcp2zZ8L', 'Take on Me', ['a-ha'], 'Hunting High and Low'],
  ['2374M0fQpWi3dLnB54qaLX', 'Africa', ['TOTO'], 'Toto IV'],
  ['0ofHAoxe9vBkTCp2UQIavz', 'Dreams - 2004 Remaster', ['Fleetwood Mac'], 'Rumours'],
  ['7KXjTSCq5nL1LoYtL7XAwS', 'HUMBLE.', ['Kendrick Lamar'], 'DAMN.'],
  ['6DCZcSspjsKoFjzjrWoCdn', "God's Plan", ['Drake'], 'Scorpion'],
  ['2xLMifQCjDGFmkHkpNLD9h', 'SICKO MODE', ['Travis Scott'], 'ASTROWORLD'],
];

const NAMES = ['Anna', 'Ben', 'Clara', 'David', 'Emma', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas', 'Kim', 'Lena', 'Max', 'Nora', 'Ole'];

const rand = (n: number) => Math.floor(Math.random() * n);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

function library(): { sources: string[]; tracks: TrackIn[] } {
  const sources = ['Liked Songs', 'Playlist · Bot Mix'];
  const picks = shuffle(CATALOG).slice(0, 6 + rand(7));
  return {
    sources,
    tracks: picks.map(([i, n, artists, al]) => ({
      i,
      n,
      a: artists.map((a) => ['', a] as [string, string]),
      d: 200_000,
      al,
      k: songKey(n, artists, al),
      src: [rand(2)],
    })),
  };
}

function startBot(index: number) {
  const name = `${NAMES[index % NAMES.length]} (Bot)`;
  const id = `bot${index}-${Math.random().toString(36).slice(2, 8)}`;
  const secret = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const lib = library();
  let votedRound = 0;
  let continuedRound = 0;
  let uploaded = false;

  const ws = new WebSocket(`${SERVER}/ws/${CODE}`, { headers: { Origin: ORIGIN } } as unknown as string[]);
  const send = (m: unknown) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  ws.onopen = () => {
    send({ t: 'hello', id, secret, name });
    setInterval(() => send({ t: 'ping' }), 25_000);
  };
  ws.onclose = () => console.log(`[${name}] disconnected`);
  ws.onmessage = async (ev) => {
    const msg = JSON.parse(String(ev.data)) as ServerMsg;
    if (msg.t === 'error') {
      console.error(`[${name}] ${msg.code}: ${msg.message}`);
      if (msg.code === 'not_found') process.exit(1);
      return;
    }
    if (msg.t !== 'state') return;
    const s: LobbyView = msg.state;
    const me = s.players.find((p) => p.id === id);

    if (!uploaded && me?.library === 'none') {
      uploaded = true;
      // Fake a short library loading phase so the progress UI is visible.
      for (let i = 0; i <= lib.tracks.length; i += 2) {
        send({ t: 'lib_progress', loaded: i, total: lib.tracks.length });
        await sleep(300 + rand(400));
      }
      send({ t: 'lib_begin', sources: lib.sources, total: lib.tracks.length });
      send({ t: 'lib_chunk', tracks: lib.tracks });
      send({ t: 'lib_end' });
      console.log(`[${name}] joined with ${lib.tracks.length} songs`);
    }

    const r = s.round;
    if (s.phase === 'voting' && r && votedRound !== r.number) {
      votedRound = r.number;
      const round = r.number;
      await sleep(2000 + rand(Math.max(1000, s.settings.voteSeconds * 700)));
      if (votedRound !== round) return;
      const ownsIt = lib.tracks.some((t) => t.i === r.track.id);
      const others = shuffle(s.players.filter((p) => p.id !== id)).slice(0, rand(3));
      const targets = [...(ownsIt ? [id] : []), ...others.map((p) => p.id)];
      if (rand(5) > 0) {
        send({ t: 'vote', targets });
        await sleep(300 + rand(1500));
      }
      send({ t: 'lock' });
    }

    if (s.phase === 'reveal' && r && continuedRound !== r.number && r.waitingFor.includes(id)) {
      continuedRound = r.number;
      await sleep(1500 + rand(4000));
      send({ t: 'continue' });
    }
  };

  process.on('SIGINT', () => send({ t: 'leave' }));
}

console.log(`Adding ${COUNT} bots to lobby ${CODE} on ${SERVER} … (Ctrl+C to remove them)`);
for (let i = 0; i < COUNT; i++) {
  startBot(i);
  await sleep(400);
}
process.on('SIGINT', () => setTimeout(() => process.exit(0), 300));
