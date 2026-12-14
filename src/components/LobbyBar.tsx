/** Lobby code, invite link, round and leave button, shown in the app header while you are in a lobby. */
import { createContext } from 'preact';
import { useContext, useEffect, useRef } from 'preact/hooks';
import type { ConnStatus } from '../net/lobbyClient';
import { CopyButton, IconWifiOff, useConfirm, type RosterEntry } from './ui';

export interface LobbyBarInfo {
  code: string;
  inviteUrl: string;
  /** e.g. "Round 5 / 20"; empty while joining */
  phaseLabel?: string;
  /** A round is running: leaving costs your score, so ask first. */
  inGame: boolean;
  conn: ConnStatus;
  /** Players in join order with their chosen labels, for the record labels. */
  players: readonly RosterEntry[];
  onLeave: () => void;
  /** Reconnect now instead of waiting for the next attempt. */
  onRetry: () => void;
}

export const LobbyBarContext = createContext<(info: LobbyBarInfo | null) => void>(() => {});

/** Puts the lobby bar into the header for as long as the calling component is mounted. */
export function useLobbyBar(info: LobbyBarInfo) {
  const set = useContext(LobbyBarContext);
  const leave = useRef(info.onLeave);
  leave.current = info.onLeave;
  const retry = useRef(info.onRetry);
  retry.current = info.onRetry;
  const players = info.players.map((p) => `${p.name}\t${p.label?.hue ?? ''}\t${p.label?.pattern ?? ''}`).join('\n');
  useEffect(() => {
    set({ ...info, onLeave: () => leave.current(), onRetry: () => retry.current() });
  }, [info.code, info.inviteUrl, info.phaseLabel, info.conn, info.inGame, players]);
  useEffect(() => () => set(null), []);
}

/** Left part: code and invite link, next to the logo. */
export function LobbyBarStart({ info }: { info: LobbyBarInfo }) {
  return (
    <div class="flex min-w-0 items-center gap-2 sm:gap-3">
      <div class="divider divider-horizontal mx-0 hidden sm:flex" aria-hidden="true" />
      <div class="flex items-baseline gap-2" aria-label={`Lobby ${info.code}`}>
        <span class="hidden text-sm text-base-content/70 md:inline">Lobby</span>
        <span class="type-display text-lg tracking-[0.04em] sm:text-2xl sm:tracking-[0.08em]">{info.code}</span>
      </div>
      <CopyButton text={info.inviteUrl} label="Invite link" labelClass="hidden sm:inline" class="btn btn-sm btn-soft btn-primary" />
    </div>
  );
}

/** Right part: round, connection and leave. */
export function LobbyBarEnd({ info }: { info: LobbyBarInfo }) {
  const [confirmDialog, confirm] = useConfirm();
  const leave = async () => {
    if (info.inGame) {
      const ok = await confirm({
        title: 'Leave the game?',
        text: 'Your score and your songs are removed from this lobby.',
        confirmLabel: 'Leave game',
        danger: true,
      });
      if (!ok) return;
    }
    info.onLeave();
  };
  return (
    <div class="flex items-center gap-2">
      {info.phaseLabel && (
        <span class="badge badge-outline hidden border-base-content/20 whitespace-nowrap md:inline-flex">{info.phaseLabel}</span>
      )}
      <span role="status" class="flex items-center">
        {info.conn === 'open' ? (
          <span class="tooltip tooltip-bottom flex items-center px-1" data-tip="Connected">
            <span class="status status-success" aria-label="Connected" />
          </span>
        ) : info.conn === 'offline' ? (
          <span class="flex items-center gap-1">
            <span class="badge badge-error badge-soft whitespace-nowrap">
              <IconWifiOff class="size-3.5" /> Offline
            </span>
            <button class="btn btn-ghost btn-xs" onClick={info.onRetry}>
              Retry
            </button>
          </span>
        ) : info.conn === 'reconnecting' ? (
          <span class="badge badge-warning badge-soft whitespace-nowrap">
            <span class="loading loading-spinner loading-xs" /> Reconnecting
          </span>
        ) : null}
      </span>
      <button class="btn btn-sm btn-ghost" onClick={() => void leave()}>
        Leave
      </button>
      <div class="divider divider-horizontal mx-0 hidden sm:flex" aria-hidden="true" />
      {confirmDialog}
    </div>
  );
}
