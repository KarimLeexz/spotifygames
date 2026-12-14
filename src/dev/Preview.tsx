/**
 * Dev-only design preview with mock data (open /?preview=voting etc. on the Vite dev server).
 * `&n=3` changes the number of players (default 8). Not included in production builds.
 */
import { useState } from 'preact/hooks';
import type { ChatEntry, LabelChoice, LobbyView, PublicPlayer } from '../../shared/protocol';
import { DEFAULT_SETTINGS } from '../../shared/protocol';
import { FinishedPanel, HighScoreCard, LobbyPanel, RevealPanel, VotingPanel } from '../components/GamePanels';
import { ChatCard } from '../components/Chat';
import { useCoverEditor } from '../components/PlayerCover';
import { PlayerList } from '../components/PlayerList';
import { PlaybackCard, type Playback } from '../components/Playback';
import { HomeScreen } from '../screens/Home';
import { useLobbyBar } from '../components/LobbyBar';

const img = (seed: string) => `https://picsum.photos/seed/${seed}/300/300`;

const ALL_PLAYERS: PublicPlayer[] = [
  { id: 'me', name: 'Karim', avatar: img('karim'), connected: true, score: 14, library: 'ready', loaded: 1347, total: 1347 },
  { id: 'p2', name: 'flame3500', audio: 'off', connected: true, score: 9, library: 'loading', loaded: 3200, total: 7830, stage: 'Liked Songs' },
  { id: 'p3', name: 'Anna', connected: true, score: 21, library: 'ready', loaded: 612, total: 612, skipped: 50 },
  { id: 'p4', name: 'Ben', avatar: img('ben'), connected: false, score: 3, library: 'ready', loaded: 2200, total: 2200 },
  { id: 'p5', name: 'Clara', audio: 'none', avatar: img('clara'), connected: true, score: -2, library: 'loading', loaded: 900, total: 4000, stage: 'Spotify rate limit – waiting 20 s' },
  { id: 'p6', name: 'Maximilian Schneider-Weber', connected: true, score: 17, library: 'ready', loaded: 5120, total: 5120 },
  { id: 'p7', name: 'xX_NightOwl_Xx', connected: true, score: 11, library: 'uploading', loaded: 1600, total: 2400 },
  { id: 'p8', name: 'Lea', audio: 'failed', avatar: img('lea'), connected: true, score: 6, library: 'ready', loaded: 830, total: 830 },
];

const track = { id: 't1', name: 'Blinding Lights', artists: ['The Weeknd'], album: 'After Hours', image: img('afterhours') };

const PREVIEW_CHAT: ChatEntry[] = [
  ['p3', 'Anna', 'ok who added 40 minutes of whale sounds'],
  ['me', 'Karim', 'not me'],
  ['p6', 'Maximilian Schneider-Weber', 'that was definitely Ben, he plays it every night before sleeping'],
  ['p4', 'Ben', 'no comment'],
  ['p8', 'Lea', 'start already 😭'],
].map(([from, name, text], i) => ({ from, name, text, at: Date.now() - (5 - i) * 47_000 }));

function buildViews(n: number): Record<string, LobbyView> {
  const players = ALL_PLAYERS.slice(0, Math.max(2, Math.min(ALL_PLAYERS.length, n)));
  const has = (id: string) => players.some((p) => p.id === id);
  const ids = (list: string[]) => list.filter(has);
  const pick = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => has(k)));

  const base = (phase: LobbyView['phase']): LobbyView => ({
    code: 'A35HL',
    phase,
    settings: { ...DEFAULT_SETTINGS },
    hostId: 'me',
    you: 'me',
    players,
    roundsPlayed: 4,
    poolSize: 9312,
    chat: PREVIEW_CHAT,
    serverNow: Date.now(),
  });

  const songs = pick({ me: 1347, p3: 612, p4: 2200, p6: 5120, p8: 830 });
  const ready = Object.keys(songs);
  const pairs = ready.flatMap((a, i) =>
    ready.slice(i + 1).map((b, j) => ({ a: a < b ? a : b, b: a < b ? b : a, shared: Math.round(Math.min(songs[a], songs[b]) * (((i * 7 + j * 13) % 9) / 10 + 0.04)) })),
  );

  return {
    lobby: {
      ...base('lobby'),
      taste: { songs, pairs },
      highscores: new URLSearchParams(location.search).has('nohs')
        ? []
        : [
            { name: 'Anna', score: 47, label: { hue: 6, pattern: 2 }, at: Date.now() - 3 * 86_400_000 },
            { name: 'Maximilian Schneider-Weber', score: 41, label: { hue: 5, pattern: 0 }, at: Date.now() - 86_400_000 },
            { name: 'Anna', score: 38, at: Date.now() - 9 * 86_400_000 },
          ],
    },
    voting: {
      ...base('voting'),
      round: {
        number: 5,
        track,
        endsAt: Date.now() + 17_000,
        locked: ids(['p3', 'p4', 'p6', 'p8']),
        voting: ids(['p3', 'p4', 'p2', 'p6', 'p8']),
        myVote: ids(['me', 'p3']),
        myLocked: false,
        waitingFor: [],
      },
    },
    reveal: {
      ...base('reveal'),
      round: {
        number: 5,
        track,
        endsAt: Date.now(),
        locked: [],
        voting: [],
        myVote: [],
        myLocked: true,
        waitingFor: ids(['p2', 'p5', 'p7']),
        reveal: {
          owners: [
            { id: 'me', sources: ['Liked Songs', 'Playlist · Car', 'Playlist · Gym 2024', 'Album · After Hours'] },
            {
              id: 'p3',
              sources: [
                'Album · After Hours',
                'Album · The Highlights',
                'Playlist · Chill',
                'Playlist · Party',
                'Playlist · 80s vibes',
                'Playlist · Summer',
                'Playlist · Sunday morning',
                'Playlist · Roadtrip',
              ],
            },
            { id: 'p6', sources: ['Top Songs · 4 weeks', 'Top Songs · 6 months', 'Liked Songs'] },
            { id: 'p8', sources: ['Playlist · Abiball 2019'] },
          ].filter((o) => has(o.id)),
          votes: pick({
            me: ids(['me', 'p3', 'p4']),
            p3: ids(['p3', 'p6']),
            p2: ids(['p5']),
            p4: ids(['me', 'p2', 'p5', 'p7']),
            p6: ids(['p6', 'p8', 'me', 'p3']),
            p8: ids(['p7']),
          }),
          deltas: pick({ me: 5, p3: 6, p2: -1, p4: 1, p6: 12, p8: -1 }),
        },
      },
    },
    finished: {
      ...base('finished'),
      // `&tie` puts the top two on equal points
      players: new URLSearchParams(location.search).has('tie') ? players.map((p) => (p.id === 'p6' ? { ...p, score: 21 } : p)) : players,
      unguessed: [
        { track: { id: 'u1', name: 'Dancing Queen', artists: ['ABBA'], album: 'Arrival', image: img('arrival') }, owners: ids(['p4']) },
        { track: { id: 'u2', name: 'Bohemian Rhapsody – Remastered 2011', artists: ['Queen'], album: 'A Night at the Opera', image: img('opera') }, owners: ids(['p6', 'p8']) },
        { track: { id: 'u3', name: 'Mr. Brightside', artists: ['The Killers'], album: 'Hot Fuss', image: img('hotfuss') }, owners: ids(['me']) },
        { track: { id: 'u4', name: 'Never Gonna Give You Up', artists: ['Rick Astley'], album: 'Whenever You Need Somebody' }, owners: ids(['p3']) },
      ].filter((u) => u.owners.length),
    },
  };
}

const fakePlayback: Playback = {
  devices: [
    { id: 'd1', name: 'Karim-PC', type: 'Computer', is_active: true, is_restricted: false },
    { id: 'd2', name: 'iPhone', type: 'Smartphone', is_active: false, is_restricted: false },
  ],
  deviceId: 'd1',
  loading: false,
  status: 'ok',
  setDeviceId: () => {},
  refresh: async () => {},
  play: async () => {},
};

export function Preview({ name }: { name: string }) {
  if (name === 'home') {
    const profile = { id: 'me', name: 'Karim' };
    return <HomeScreen session={{ status: 'ready', profile }} onSessionChange={() => {}} />;
  }
  return <LobbyPreview name={name} />;
}

function LobbyPreview({ name }: { name: string }) {
  const n = Number(new URLSearchParams(location.search).get('n') ?? 8);
  const views = buildViews(n);
  const base = views[name] ?? views.lobby;
  // Your label pick works here too, so the picker can be tried out.
  const [mine, setMine] = useState<LabelChoice>();
  const [myName, setMyName] = useState<string>();
  const [chat, setChat] = useState<ChatEntry[]>(PREVIEW_CHAT);
  // `&nophoto` shows you without a Spotify photo (label with pattern)
  const noPhoto = new URLSearchParams(location.search).has('nophoto');
  const view = {
    ...base,
    chat: new URLSearchParams(location.search).has('nochat') ? [] : chat,
    players: base.players.map((p) =>
      p.id === base.you ? { ...p, name: myName ?? p.name, label: mine ?? p.label, avatar: noPhoto ? undefined : p.avatar } : p,
    ),
  };
  const { open: editCover, dialog: coverDialog } = useCoverEditor(view, setMine, setMyName, new URLSearchParams(location.search).has('cover'));
  // `&guest` shows the screen as a player who is not the host
  const props = { view, isHost: !new URLSearchParams(location.search).has('guest'), send: () => true };
  const players = <PlayerList {...props} onEditCover={editCover} onRename={setMyName} class="lg:min-h-0" />;
  useLobbyBar({ code: view.code, inviteUrl: '#', phaseLabel: view.phase === 'lobby' ? 'Waiting room' : view.phase === 'finished' ? 'Game over' : 'Round 5 / 20', conn: new URLSearchParams(location.search).has('offline') ? 'offline' : 'open', inGame: view.phase === 'voting' || view.phase === 'reveal', players: view.players.map((p) => ({ name: p.name, label: p.label })), onLeave: () => {}, onRetry: () => {} });
  return (
    <div class="flex flex-col gap-6">
      {coverDialog}
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="min-w-0">
          {view.phase === 'lobby' && <LobbyPanel {...props}>{players}</LobbyPanel>}
          {view.phase === 'voting' && <VotingPanel {...props} clockOffset={0} />}
          {view.phase === 'reveal' && <RevealPanel {...props} />}
          {view.phase === 'finished' && <FinishedPanel {...props} />}
        </section>
        <aside class="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:h-[calc(100dvh-7.5rem)] lg:self-start">
          {view.phase === 'lobby' ? <HighScoreCard view={view} /> : players}
          <ChatCard
            chat={view.chat}
            you={view.you}
            onSend={(text) => (setChat((c) => [...c, { from: 'me', name: myName ?? 'Karim', text, at: Date.now() }]), true)}
            class="h-64 shrink-0 lg:h-auto lg:min-h-52 lg:flex-1 lg:shrink"
          />
          <PlaybackCard playback={fakePlayback} currentTrackId={view.round?.track.id} />
        </aside>
      </div>
    </div>
  );
}
