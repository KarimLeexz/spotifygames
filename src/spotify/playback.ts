import { spotify, SpotifyError } from './api';

export interface Device {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  is_restricted: boolean;
}

export async function getDevices(): Promise<Device[]> {
  const res = await spotify<{ devices: (Device & { id: string | null })[] }>('/me/player/devices');
  return (res?.devices ?? []).filter((d): d is Device => !!d.id && !d.is_restricted);
}

/** Starts the track from the beginning on the given device. */
export async function playTrack(deviceId: string, trackId: string): Promise<void> {
  const body = JSON.stringify({ uris: [`spotify:track:${trackId}`], position_ms: 0 });
  try {
    await spotify(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', body });
  } catch (err) {
    if (err instanceof SpotifyError && err.status === 404) {
      // Device went to sleep: wake it up by transferring playback, then retry once.
      await spotify('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play: false }) });
      await new Promise((r) => setTimeout(r, 600));
      await spotify(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', body });
      return;
    }
    throw err;
  }
}

export async function pause(deviceId: string): Promise<void> {
  try {
    await spotify(`/me/player/pause?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT' });
  } catch {
    /* already paused / no active device */
  }
}

export function playbackErrorMessage(err: unknown): string {
  if (err instanceof SpotifyError) {
    if (err.status === 404) return 'Spotify device not found. Open Spotify on that device and refresh the device list.';
    if (err.status === 403) return 'Spotify refused playback (Premium is required to control playback).';
    return err.message;
  }
  return (err as Error)?.message ?? 'Playback failed';
}
