/**
 * Dev-only design preview with mock data (open /?preview=voting etc. on the Vite dev server).
 * Not included in production builds.
 */
import type { LobbyView, PublicPlayer } from '../../shared/protocol';
import { DEFAULT_SETTINGS } from '../../shared/protocol';
import { FinishedPanel, LobbyPanel, RevealPanel, VotingPanel } from '../components/GamePanels';
import { PlayerList } from '../components/PlayerList';
import { PlaybackCard, type Playback } from '../components/Playback';
import { LobbyHeader } from '../screens/Lobby';

const img = (seed: string) => `https://picsum.photos/seed/${seed}/300/300`;

const players: PublicPlayer[] = [
  { id: 'me', name: 'Karim', avatar: img('karim'), connected: true, score: 14, library: 'ready', loaded: 1347, total: 1347 },
  { id: 'p2', name: 'flame3500', avatar: img('flame'), connected: true, score: 9, library: 'loading', loaded: 3200, total: 7830, stage: 'Liked Songs' },
  { id: 'p3', name: 'Anna', connected: true, score: 21, library: 'ready', loaded: 612, total: 612, skipped: 50 },
  { id: 'p4', name: 'Ben', avatar: img('ben'), connected: false, score: 3, library: 'ready', loaded: 2200, total: 2200 },
  { id: 'p5', name: 'Clara', avatar: img('clara'), connected: true, score: -2, library: 'loading', loaded: 900, total: 4000, stage: 'Spotify rate limit – waiting 20 s' },
];

const track = { id: 't1', name: 'Blinding Lights', artists: ['The Weeknd'], album: 'After Hours', image: img('afterhours') };

function base(phase: LobbyView['phase']): LobbyView {
  return {
    code: 'A35HL',
    phase,
    settings: { ...DEFAULT_SETTINGS },
    hostId: 'me',
    you: 'me',
    players,
    roundsPlayed: 4,
    poolSize: 9312,
    serverNow: Date.now(),
  };
}

const views: Record<string, LobbyView> = {
  lobby: base('lobby'),
  voting: {
    ...base('voting'),
    round: {
      number: 5,
      track,
      endsAt: Date.now() + 17_000,
      locked: ['p3', 'p4'],
      voting: ['p3', 'p4', 'p2'],
      myVote: ['me', 'p3'],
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
      waitingFor: ['p2', 'p5'],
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
        ],
        votes: { me: ['me', 'p3', 'p4'], p3: ['p3'], p2: ['p5'] },
        deltas: { me: 5, p3: 3, p2: -1 },
      },
    },
  },
  finished: { ...base('finished'), endReason: undefined },
};

const fakePlayback: Playback = {
  devices: [
    { id: 'd1', name: 'Karim-PC', type: 'Computer', is_active: true, is_restricted: false },
    { id: 'd2', name: 'iPhone', type: 'Smartphone', is_active: false, is_restricted: false },
  ],
  deviceId: 'd1',
  loading: false,
  setDeviceId: () => {},
  refresh: async () => {},
  play: async () => {},
};

export function Preview({ name }: { name: string }) {
  const view = views[name] ?? views.lobby;
  const props = { view, isHost: true, send: () => true };
  return (
    <div class="flex flex-col gap-4">
    <LobbyHeader code={view.code} inviteUrl="#" phaseLabel={view.phase === 'lobby' ? 'Waiting room' : 'Round 5 / 20'} connected onLeave={() => {}} />
    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section class="min-w-0">
        {view.phase === 'lobby' && <LobbyPanel {...props} />}
        {view.phase === 'voting' && <VotingPanel {...props} clockOffset={0} />}
        {view.phase === 'reveal' && <RevealPanel {...props} />}
        {view.phase === 'finished' && <FinishedPanel {...props} />}
      </section>
      <aside class="flex flex-col gap-4">
        <PlayerList {...props} />
        <PlaybackCard playback={fakePlayback} currentTrackId={view.round?.track.id} />
      </aside>
    </div>
    </div>
  );
}
