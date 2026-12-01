import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { MfeShellUser } from '../types/bookClub';
import { clubStore, selectCurrentUser } from './clubStore';

export function useClubSession({
  supabaseClient,
  shellUser,
}: {
  supabaseClient?: unknown;
  shellUser?: MfeShellUser;
}) {
  const state = useSyncExternalStore(clubStore.subscribe, clubStore.getState, clubStore.getState);

  useEffect(() => clubStore.attach(supabaseClient), [supabaseClient]);

  const shellId = shellUser?.id;
  const shellName = shellUser?.displayName;
  const shellHandle = shellUser?.handle;
  const shellColor = shellUser?.avatarColor;
  useEffect(() => {
    clubStore.syncShellUser(
      shellId
        ? { id: shellId, displayName: shellName ?? '', handle: shellHandle, avatarColor: shellColor }
        : undefined
    );
  }, [shellId, shellName, shellHandle, shellColor]);

  const currentUser = useMemo(() => selectCurrentUser(state), [state]);

  return { state, currentUser };
}
