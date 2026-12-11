import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { MfeShellUser } from '../types/bookClub';
import { createBookClubSupabaseClient } from '../lib/supabase';
import { clubStore, selectCurrentUser } from './clubStore';

const AUTH_STORAGE_KEY = 'auth-storage';

interface PersistedAuthUser {
  id: string;
  name: string;
  email?: string;
  thumbnail?: string;
  expiresAt?: string | number;
  token: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readPersistedAuthUser(): PersistedAuthUser | undefined {
  if (typeof window === 'undefined') return undefined;

  const serialized = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!serialized) return undefined;

  let persisted: unknown;
  try {
    persisted = JSON.parse(serialized);
  } catch {
    throw new Error(`Unable to parse persisted authentication data from "${AUTH_STORAGE_KEY}"`);
  }

  if (!isRecord(persisted) || !isRecord(persisted.state) || !isRecord(persisted.state.user)) {
    return undefined;
  }

  const user = persisted.state.user;
  if (typeof user.id !== 'string' || typeof user.name !== 'string' || typeof user.token !== 'string' || !user.token) {
    throw new Error(`Persisted user in "${AUTH_STORAGE_KEY}" is missing an ID, name, or access token`);
  }
  if (
    user.expiresAt !== undefined &&
    typeof user.expiresAt !== 'string' &&
    typeof user.expiresAt !== 'number'
  ) {
    throw new Error(`Persisted user in "${AUTH_STORAGE_KEY}" has an invalid token expiry`);
  }

  return {
    id: user.id,
    name: user.name,
    email: typeof user.email === 'string' ? user.email : undefined,
    thumbnail: typeof user.thumbnail === 'string' ? user.thumbnail : undefined,
    expiresAt: user.expiresAt,
    token: user.token,
  };
}

function assertTokenIsCurrent(expiresAt: string | number | undefined): void {
  if (expiresAt === undefined) return;

  const numericExpiry = typeof expiresAt === 'number' || /^\d+$/.test(expiresAt)
    ? Number(expiresAt)
    : Number.NaN;
  const expiryMs = Number.isFinite(numericExpiry)
    ? numericExpiry < 1_000_000_000_000
      ? numericExpiry * 1000
      : numericExpiry
    : Date.parse(String(expiresAt));

  if (!Number.isFinite(expiryMs)) {
    throw new Error(`Persisted user in "${AUTH_STORAGE_KEY}" has an invalid token expiry`);
  }
  if (expiryMs <= Date.now()) {
    throw new Error('The saved access token has expired. Sign in again in the Library Shell.');
  }
}

export function useClubSession({
  supabaseClient,
}: {
  supabaseClient?: unknown;
}) {
  const state = useSyncExternalStore(clubStore.subscribe, clubStore.getState, clubStore.getState);

  const authUser = useMemo(() => readPersistedAuthUser(), []);
  const tokenBackedClient = useMemo(() => {
    if (!authUser) return null;

    const client = createBookClubSupabaseClient(undefined, undefined, async () => {
      const currentUser = readPersistedAuthUser();
      if (!currentUser) {
        throw new Error(`No authenticated user was found in "${AUTH_STORAGE_KEY}"`);
      }
      assertTokenIsCurrent(currentUser.expiresAt);
      return currentUser.token;
    });
    if (!client) {
      throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required for Book Club authentication');
    }
    return client;
  }, [authUser?.id]);

  const authenticatedClient = tokenBackedClient ?? supabaseClient;
  useEffect(() => clubStore.attach(authenticatedClient), [authenticatedClient]);

  const localUser: MfeShellUser | undefined = authUser
    ? {
        id: authUser.id,
        displayName: authUser.name,
        handle: authUser.email?.split('@')[0],
      }
    : undefined;
  useEffect(() => {
    clubStore.syncShellUser(localUser);
  }, [localUser?.id, localUser?.displayName, localUser?.handle]);

  const currentUser = useMemo(() => {
    if (!localUser?.id) return selectCurrentUser(state);

    const profile = state.snapshot.profiles.find((item) => item.id === localUser.id);
    if (profile) return profile;

    const displayName = localUser.displayName || 'Reader';
    return {
      id: localUser.id,
      displayName,
      handle: localUser.handle || displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'reader',
      avatarColor: '#1E3A8A',
    };
  }, [state, localUser?.id, localUser?.displayName, localUser?.handle]);

  return { state, currentUser };
}
