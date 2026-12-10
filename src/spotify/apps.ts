import { BUILT_IN_APPS } from '../../shared/config';
import { load, save } from '../storage';

/** Which Spotify app (client id) this browser logs in with. */
export interface AppChoice {
  kind: 'builtin' | 'custom';
  clientId: string;
}

const CHOICE_KEY = 'sg.app';
const ACCESS_KEY = 'sg.accessToken';

export function getAppChoice(): AppChoice {
  const c = load<AppChoice>(CHOICE_KEY);
  if (c?.kind === 'custom' && /^[0-9a-f]{32}$/i.test(c.clientId)) return c;
  if (c?.kind === 'builtin' && BUILT_IN_APPS.some((a) => a.clientId === c.clientId)) return c;
  return { kind: 'builtin', clientId: BUILT_IN_APPS[0].clientId };
}

/** Whether this browser already picked an app (returning visitor). */
export function hasAppChoice(): boolean {
  return load<AppChoice>(CHOICE_KEY) !== null;
}

export function setAppChoice(choice: AppChoice) {
  save(CHOICE_KEY, choice);
}

export function appLabel(choice: AppChoice): string {
  if (choice.kind === 'custom') return 'Your developer app';
  return BUILT_IN_APPS.find((a) => a.clientId === choice.clientId)?.label ?? 'App';
}

/** Built-in app that comes after the current one (for "try the next app"). */
export function nextBuiltIn(clientId: string): string | undefined {
  const i = BUILT_IN_APPS.findIndex((a) => a.clientId === clientId);
  return BUILT_IN_APPS[i + 1]?.clientId;
}

export const getAccessRequestToken = () => load<string>(ACCESS_KEY);
export const setAccessRequestToken = (token: string | null) => save(ACCESS_KEY, token);
