import type { AccessStatus, AdminEntry } from '../../shared/protocol';
import { SERVER_URL } from '../env';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${SERVER_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export const requestAccess = (name: string, email: string) =>
  call<{ token: string; status: AccessStatus }>('/api/access/request', {
    method: 'POST',
    body: JSON.stringify({ name, email }),
  });

export const accessStatus = (token: string) => call<AccessStatus>(`/api/access/status?token=${encodeURIComponent(token)}`);

export interface AdminList {
  entries: AdminEntry[];
  apps: { clientId: string; label: string; capacity: number; used: number }[];
}

export function admin<T = { ok: boolean }>(password: string, action: string, body: Record<string, unknown> = {}) {
  return call<T>(`/api/admin/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${password}` },
    body: JSON.stringify(body),
  });
}
