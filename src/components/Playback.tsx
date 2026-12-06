import { useCallback, useEffect, useState } from 'preact/hooks';
import type { LogFn } from '../spotify/library';
import { getDevices, playbackErrorMessage, playTrack, type Device } from '../spotify/playback';
import { load, save } from '../storage';
import { IconPlay, IconRefresh, useToast } from './ui';

const OFF = 'off';

export interface Playback {
  devices: Device[];
  deviceId: string;
  loading: boolean;
  setDeviceId(id: string): void;
  refresh(): Promise<void>;
  play(trackId: string): Promise<void>;
}

export function usePlayback(log: LogFn = () => {}): Playback {
  const toast = useToast();
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceId, setDeviceIdState] = useState<string>(() => load<string>('sg.device') ?? '');
  const [loading, setLoading] = useState(false);

  const setDeviceId = (id: string) => {
    log('info', 'device selected', { device: id === OFF ? 'off' : id });
    save('sg.device', id);
    setDeviceIdState(id);
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getDevices();
      setDevices(list);
      log('info', 'devices', { devices: list.map((d) => `${d.name} (${d.type}${d.is_active ? ', active' : ''})`) });
      const stored = load<string>('sg.device') ?? '';
      // Auto-pick a device if nothing (valid) is selected yet.
      if (stored !== OFF && !list.some((d) => d.id === stored) && list.length) {
        setDeviceId((list.find((d) => d.is_active) ?? list[0]).id);
      }
    } catch (err) {
      log('warn', 'device list failed', { error: playbackErrorMessage(err) });
      toast(playbackErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const play = useCallback(
    async (trackId: string) => {
      const id = load<string>('sg.device') ?? '';
      if (id === OFF) return;
      if (!id) {
        log('warn', 'play skipped: no device selected', { trackId });
        toast('Pick a Spotify device to hear the songs.', 'warning');
        return;
      }
      const t0 = performance.now();
      try {
        await playTrack(id, trackId);
        log('info', 'playback started', { trackId, ms: Math.round(performance.now() - t0) });
      } catch (err) {
        log('warn', 'playback failed', { trackId, error: playbackErrorMessage(err) });
        toast(playbackErrorMessage(err), 'error');
      }
    },
    [],
  );

  return { devices, deviceId, loading, setDeviceId, refresh, play };
}

export function PlaybackCard({ playback, currentTrackId }: { playback: Playback; currentTrackId?: string }) {
  const { devices, deviceId, loading, setDeviceId, refresh, play } = playback;
  const missing = deviceId && deviceId !== OFF && !devices.some((d) => d.id === deviceId);
  return (
    <div class="card card-border bg-base-100">
      <div class="card-body gap-2 p-4">
        <div class="flex items-center justify-between">
          <h3 class="card-title text-base">Playback device</h3>
          <div class="tooltip tooltip-left" data-tip="Refresh devices">
            <button class="btn btn-ghost btn-xs btn-circle" onClick={() => void refresh()} disabled={loading} aria-label="Refresh devices">
              {loading ? <span class="loading loading-spinner loading-xs" /> : <IconRefresh class="size-4" />}
            </button>
          </div>
        </div>
        <select class="select w-full" value={missing ? '' : deviceId} onChange={(e) => setDeviceId(e.currentTarget.value)}>
          <option value="" disabled>
            {devices.length ? 'Choose a device…' : 'No devices found'}
          </option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.type.toLowerCase()})
            </option>
          ))}
          <option value={OFF}>Don't play on my side</option>
        </select>
        {!devices.length && (
          <p class="text-xs text-base-content/60">
            Open Spotify on your computer or phone (play and pause any song once), then hit refresh.
          </p>
        )}
        {missing && <p class="text-xs text-warning">Your saved device is offline. Open Spotify there and refresh.</p>}
        {currentTrackId && deviceId && deviceId !== OFF && (
          <button class="btn btn-sm btn-soft" onClick={() => void play(currentTrackId)}>
            <IconPlay class="size-3.5" /> Restart song
          </button>
        )}
      </div>
    </div>
  );
}
