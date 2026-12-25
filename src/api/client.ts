import type { ParsedGoogleDay, Trip } from '../types';

export interface AuthUser {
  id: string;
  identifier: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: 'admin' | 'user';
  owntracksToken: string;
}

export interface AdminUserSummary {
  id: string;
  identifier: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: 'admin' | 'user';
  hasPassword: boolean;
  owntracksToken: string;
  tripCount: number;
  owntracksPointCount: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface OwnTracksConfig {
  url: string;
  deviceId: string;
  tid: string;
  otrcJson: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Erreur serveur (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // ignore parse errors
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}

// ---------- Auth ----------
export async function checkIdentifier(identifier: string): Promise<{
  status: 'unknown' | 'needs_password' | 'has_password';
  displayName?: string;
}> {
  return apiFetch('/api/auth/check-identifier', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
}

export async function setupPassword(identifier: string, password: string): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser }>('/api/auth/setup-password', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  return data.user;
}

export async function login(identifier: string, password: string): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  return data.user;
}

export async function logout(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' });
}

export async function fetchMe(): Promise<AuthUser | null> {
  try {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/me');
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

// ---------- Admin ----------
export async function fetchAdminUsers(): Promise<AdminUserSummary[]> {
  const data = await apiFetch<{ users: AdminUserSummary[] }>('/api/admin/users');
  return data.users;
}

export async function createAdminUser(payload: {
  email?: string;
  username?: string;
  displayName: string;
}): Promise<AdminUserSummary> {
  const data = await apiFetch<{ user: AdminUserSummary }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function resetAdminUserPassword(userId: string): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
  });
}

export async function deleteAdminUser(userId: string): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminUserOwnTracksConfig(userId: string): Promise<OwnTracksConfig> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/owntracks-config`);
}

// ---------- Trips ----------
export async function fetchTrips(): Promise<Trip[]> {
  const data = await apiFetch<{ trips: Trip[] }>('/api/trips');
  return data.trips;
}

export async function upsertTrip(trip: Trip): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(trip.id)}`, {
    method: 'PUT',
    body: JSON.stringify(trip),
  });
}

export async function deleteRemoteTrip(tripId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}`, {
    method: 'DELETE',
  });
}

export async function bulkUploadTrips(
  trips: Trip[],
  mode: 'merge' | 'replace'
): Promise<number> {
  const data = await apiFetch<{ ok: boolean; count: number }>('/api/trips/bulk', {
    method: 'POST',
    body: JSON.stringify({ trips, mode }),
  });
  return data.count;
}

export async function createPrintToken(tripId: string): Promise<string> {
  const data = await apiFetch<{ token: string }>(
    `/api/trips/${encodeURIComponent(tripId)}/print-token`,
    { method: 'POST' }
  );
  return data.token;
}

export async function fetchTripByPrintToken(token: string): Promise<Trip> {
  const data = await apiFetch<{ trip: Trip }>(`/api/print/${encodeURIComponent(token)}`);
  return data.trip;
}

// ---------- OwnTracks ----------
export async function fetchOwnTracksDays(): Promise<{
  days: ParsedGoogleDay[];
  totalPoints: number;
}> {
  return apiFetch('/api/owntracks/days');
}

export async function fetchMyOwnTracksConfig(): Promise<OwnTracksConfig> {
  return apiFetch('/api/owntracks/config');
}

export function downloadOwnTracksConfigFile(config: OwnTracksConfig, label: string): void {
  const safeName = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .toLowerCase()
    .replace(/^-+|-+$/g, '') || 'lorgatrip';
  const blob = new Blob([JSON.stringify(config.otrcJson, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lorgatrip-${safeName}.otrc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
