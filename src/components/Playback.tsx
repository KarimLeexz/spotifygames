import { useCallback, useEffect, useState } from "preact/hooks";
import type { AudioStatus } from "../../shared/protocol";
import type { LogFn } from "../spotify/library";
import {
  getDevices,
  playbackErrorMessage,
  playTrack,
  type Device,
} from "../spotify/playback";
import { load, save } from "../storage";
import { IconPlay, IconRefresh, useToast } from "./ui";

const OFF = "off";

export interface Playback {
  devices: Device[];
  deviceId: string;
  loading: boolean;
  /** Whether this player hears the songs; shown to everyone in the player list. */
  status: AudioStatus;
  setDeviceId(id: string): void;
  refresh(): Promise<void>;
  play(trackId: string): Promise<void>;
}

export function usePlayback(log: LogFn = () => {}): Playback {
  const toast = useToast();
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceId, setDeviceIdState] = useState<string>(
    () => load<string>("sg.device") ?? "",
  );
  const [loading, setLoading] = useState(false);
  const [listed, setListed] = useState(false);
  const [failed, setFailed] = useState(false);

  const setDeviceId = (id: string) => {
    log("info", "device selected", { device: id === OFF ? "off" : id });
    save("sg.device", id);
    setDeviceIdState(id);
    setFailed(false);
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getDevices();
      setDevices(list);
      setListed(true);
      log("info", "devices", {
        devices: list.map(
          (d) => `${d.name} (${d.type}${d.is_active ? ", active" : ""})`,
        ),
      });
      const stored = load<string>("sg.device") ?? "";
      // Auto-pick a device if nothing (valid) is selected yet.
      if (stored !== OFF && !list.some((d) => d.id === stored) && list.length) {
        setDeviceId((list.find((d) => d.is_active) ?? list[0]).id);
      }
    } catch (err) {
      log("warn", "device list failed", { error: playbackErrorMessage(err) });
      toast(playbackErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const play = useCallback(async (trackId: string) => {
    const id = load<string>("sg.device") ?? "";
    if (id === OFF) return;
    if (!id) {
      log("warn", "play skipped: no device selected", { trackId });
      toast("Pick a Spotify device to hear the songs.", "warning");
      return;
    }
    const t0 = performance.now();
    try {
      await playTrack(id, trackId);
      setFailed(false);
      log("info", "playback started", {
        trackId,
        ms: Math.round(performance.now() - t0),
      });
    } catch (err) {
      setFailed(true);
      log("warn", "playback failed", {
        trackId,
        error: playbackErrorMessage(err),
      });
      toast(playbackErrorMessage(err), "error");
    }
  }, []);

  // Until the device list arrived, a stored device counts as fine.
  const known = !listed || devices.some((d) => d.id === deviceId);
  const status: AudioStatus =
    deviceId === OFF
      ? "off"
      : !deviceId || !known
        ? "none"
        : failed
          ? "failed"
          : "ok";

  return { devices, deviceId, loading, status, setDeviceId, refresh, play };
}

export function PlaybackCard({
  playback,
  currentTrackId,
}: {
  playback: Playback;
  currentTrackId?: string;
}) {
  const { devices, deviceId, loading, setDeviceId, refresh, play } = playback;
  const missing =
    deviceId && deviceId !== OFF && !devices.some((d) => d.id === deviceId);
  return (
    <section class="card bg-base-100 shadow-surface">
      <div class="card-body gap-2 p-4">
        <div class="flex items-center justify-between">
          <h2 class="type-wide text-lg">Playback device</h2>
          <div class="flex items-center gap-1">
            {currentTrackId && deviceId && deviceId !== OFF && (
              <div class="tooltip tooltip-left" data-tip="Restart song">
                <button
                  class="btn btn-ghost btn-xs btn-circle"
                  onClick={() => void play(currentTrackId)}
                  aria-label="Restart song"
                >
                  <IconPlay class="size-3.5" />
                </button>
              </div>
            )}
            <div class="tooltip tooltip-left" data-tip="Refresh devices">
              <button
                class="btn btn-ghost btn-xs btn-circle"
                onClick={() => void refresh()}
                disabled={loading}
                aria-label="Refresh devices"
              >
                {loading ? (
                  <span class="loading loading-spinner loading-xs" />
                ) : (
                  <IconRefresh class="size-4" />
                )}
              </button>
            </div>
          </div>
        </div>
        <select
          class="select w-full"
          value={missing ? "" : deviceId}
          onChange={(e) => setDeviceId(e.currentTarget.value)}
        >
          <option value="" disabled>
            {devices.length ? "Choose a device…" : "No devices found"}
          </option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.type.toLowerCase()})
            </option>
          ))}
          <option value={OFF}>Don't play on my side</option>
        </select>
        {!devices.length && (
          <p class="text-xs text-base-content/70">
            Open Spotify on a device, then refresh.
          </p>
        )}
        {missing && (
          <p class="text-xs text-warning">Saved device is offline.</p>
        )}
      </div>
    </section>
  );
}
