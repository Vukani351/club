import { useEffect, useState } from 'react';
import { ClubDirectoryView } from '../components/ClubDirectoryView';
import { CreateClubModal, JoinClubModal } from '../components/Modals';
import type { MfeEntryProps, MfeInitialLibraryBook } from '../types/bookClub';
import { clubStore } from './clubStore';
import { emitMfeHostEvent } from './mfeContract';
import { EntryFrame } from './EntryFrame';
import { useClubSession } from './useClubSession';

export interface ClubDirectoryEntryProps extends MfeEntryProps {
  /** Pre-fills the create-club modal when the shell is starting a club for a library book */
  initialLibraryBook?: MfeInitialLibraryBook;
}

/** Club directory: browse, create and join clubs. Opening or joining a club emits `book-club:club-opened`. */
export function ClubDirectoryEntry({
  supabaseClient,
  embedded = true,
  initialLibraryBook,
  onHostEvent,
}: ClubDirectoryEntryProps) {
  const { state, currentUser } = useClubSession({ supabaseClient });
  const [showCreateClub, setShowCreateClub] = useState(false);
  const [showJoinClub, setShowJoinClub] = useState(false);

  useEffect(() => {
    if (!state.loading) void clubStore.loadCurrentClubBooks();
  }, [state.loading]);

  const openClub = (clubId: string, clubName: string) => {
    emitMfeHostEvent({ type: 'book-club:club-opened', payload: { clubId, clubName } }, onHostEvent);
  };

  const handleCreateClub = async (input: Omit<Parameters<typeof clubStore.createClub>[0], 'createdBy'>) => {
    const result = await clubStore.createClub({ ...input, createdBy: currentUser.id });
    setShowCreateClub(false);
    openClub(result.club.id, result.club.name);
  };

  const handleJoinByCode = async (inviteCode: string) => {
    const result = await clubStore.joinClub({ inviteCode, userId: currentUser.id });
    setShowJoinClub(false);
    openClub(result.club.id, result.club.name);
  };

  const handleJoinByClubId = async (clubId: string) => {
    const result = await clubStore.joinClub({ clubId, userId: currentUser.id });
    openClub(result.club.id, result.club.name);
  };

  const handleOpenClub = (clubId: string) => {
    const club = state.snapshot.clubs.find((c) => c.id === clubId);
    if (club) openClub(club.id, club.name);
  };

  return (
    <EntryFrame embedded={embedded} state={state}>
      <ClubDirectoryView
        clubs={state.snapshot.clubs}
        books={state.snapshot.books}
        members={state.snapshot.members}
        readingLogs={state.snapshot.readingLogs}
        currentUser={currentUser}
        onOpenClub={handleOpenClub}
        onJoinClub={handleJoinByClubId}
        onOpenCreateClubModal={() => setShowCreateClub(true)}
        onOpenJoinModal={() => setShowJoinClub(true)}
      />

      {showCreateClub && (
        <CreateClubModal
          initialBookDefaults={initialLibraryBook}
          onClose={() => setShowCreateClub(false)}
          onSubmit={handleCreateClub}
        />
      )}

      {showJoinClub && <JoinClubModal onClose={() => setShowJoinClub(false)} onSubmit={handleJoinByCode} />}
    </EntryFrame>
  );
}

export default ClubDirectoryEntry;
