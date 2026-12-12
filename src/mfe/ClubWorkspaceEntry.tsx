import { useEffect, useMemo, useState } from 'react';
import { Box, FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { ClubSidebar } from '../components/ClubSidebar';
import { ChapterRail } from '../components/ChapterRail';
import { ChapterChatPane } from '../components/ChapterChatPane';
import { AddBookModal, JoinClubModal, NewDiscussionModal } from '../components/Modals';
import type { MfeEntryProps } from '../types/bookClub';
import {
  clubStore,
  selectActiveBook,
  selectBookDiscussions,
  selectUserReadingLog,
} from './clubStore';
import { emitMfeHostEvent } from './mfeContract';
import { EntryFrame } from './EntryFrame';
import { useClubSession } from './useClubSession';

export interface ClubWorkspaceEntryProps extends MfeEntryProps {
  clubId?: string;
  onOpenProgress?: (clubId: string) => void;
}

export function ClubWorkspaceEntry({
  clubId,
  shellUser,
  supabaseClient,
  embedded = true,
  onHostEvent,
  onOpenProgress,
}: ClubWorkspaceEntryProps) {
  const { state, currentUser } = useClubSession({ supabaseClient });
  const { snapshot } = state;

  const [selectedClubId, setSelectedClubId] = useState(clubId ?? '');
  const [selectedBookId, setSelectedBookId] = useState('');
  const [activeDiscussionId, setActiveDiscussionId] = useState('');
  const [showJoinClub, setShowJoinClub] = useState(false);
  const [showAddBook, setShowAddBook] = useState(false);
  const [showNewDiscussion, setShowNewDiscussion] = useState(false);

  // A new clubId from the host takes over the selection.
  useEffect(() => {
    setSelectedClubId(clubId ?? '');
    setSelectedBookId('');
  }, [clubId]);

  const activeClub = useMemo(
    () => snapshot.clubs.find((c) => c.id === selectedClubId) || snapshot.clubs[0],
    [snapshot.clubs, selectedClubId]
  );
  useEffect(() => {
    if (activeClub) void clubStore.loadWorkspaceForClub(activeClub.id);
  }, [activeClub?.id]);

  const activeBook = useMemo(() => {
    const clubBooks = snapshot.books.filter((book) => book.clubId === activeClub?.id);
    return (
      clubBooks.find((book) => book.id === selectedBookId) ||
      selectActiveBook(snapshot, activeClub)
    );
  }, [snapshot.books, activeClub, selectedBookId]);
  const clubBooks = useMemo(
    () => snapshot.books.filter((book) => book.clubId === activeClub?.id),
    [snapshot.books, activeClub?.id]
  );

  useEffect(() => {
    if (!activeBook) {
      setSelectedBookId('');
      return;
    }
    setSelectedBookId((current) => current || activeBook.id);
  }, [activeBook?.id]);
  const activeBookDiscussions = useMemo(
    () => selectBookDiscussions(snapshot, activeClub, activeBook),
    [snapshot, activeClub, activeBook]
  );
  const activeDiscussion = useMemo(
    () => activeBookDiscussions.find((d) => d.id === activeDiscussionId),
    [activeBookDiscussions, activeDiscussionId]
  );
  const userReadingLog = useMemo(
    () => selectUserReadingLog(snapshot, activeClub, activeBook, currentUser.id),
    [snapshot, activeClub, activeBook, currentUser.id]
  );

  // Keep the selected discussion valid when the book or its discussions change.
  useEffect(() => {
    if (activeBookDiscussions.length === 0) {
      setActiveDiscussionId('');
      return;
    }
    if (!activeBookDiscussions.some((d) => d.id === activeDiscussionId)) {
      const sorted = [...activeBookDiscussions].sort((a, b) => a.chapterNumber - b.chapterNumber);
      setActiveDiscussionId(sorted[0].id);
    }
  }, [activeBookDiscussions, activeDiscussionId]);

  const handleSelectClub = (id: string) => {
    setSelectedClubId(id);
    const club = snapshot.clubs.find((c) => c.id === id);
    if (club) {
      emitMfeHostEvent(
        { type: 'book-club:club-changed', payload: { clubId: club.id, clubName: club.name } },
        onHostEvent
      );
    }
  };

  const handleJoinByCode = async (inviteCode: string) => {
    const result = await clubStore.joinClub({ inviteCode, userId: currentUser.id });
    setShowJoinClub(false);
    setSelectedClubId(result.club.id);
    emitMfeHostEvent(
      { type: 'book-club:club-opened', payload: { clubId: result.club.id, clubName: result.club.name } },
      onHostEvent
    );
  };

  const handleJoinByClubId = async (id: string) => {
    const result = await clubStore.joinClub({ clubId: id, userId: currentUser.id });
    emitMfeHostEvent(
      { type: 'book-club:club-opened', payload: { clubId: result.club.id, clubName: result.club.name } },
      onHostEvent
    );
  };

  const handleAddBook = async (input: {
    title: string;
    author: string;
    totalChapters: number;
    totalPages: number;
    synopsis: string;
    externalLibraryBookId?: string;
  }) => {
    if (!activeClub) return;
    await clubStore.addBook({
      clubId: activeClub.id,
      ...input,
      status: 'current',
      createdBy: currentUser.id,
    });
  };

  const handleCreateDiscussion = async (input: {
    chapterNumber: number;
    chapterTitle: string;
    title: string;
    openingPrompt: string;
    isSpoilerGuarded: boolean;
  }) => {
    if (!activeClub || !activeBook) return;
    const discussion = await clubStore.createDiscussion({
      clubId: activeClub.id,
      bookId: activeBook.id,
      ...input,
      createdBy: currentUser.id,
    });
    setActiveDiscussionId(discussion.id);
    emitMfeHostEvent({ type: 'book-club:discussion-created', payload: { discussion } }, onHostEvent);
  };

  const handleSendMessage = async (input: {
    discussionId: string;
    body: string;
    quoteExcerpt?: string;
    pageReference?: number;
    replyToId?: string;
  }) => {
    if (!activeClub) return;
    await clubStore.sendMessage({ ...input, clubId: activeClub.id, userId: currentUser.id });
  };

  return (
    <EntryFrame embedded={embedded} state={state}>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: { xs: 'column', lg: 'row' },
        }}
      >
        <ClubSidebar
          clubs={snapshot.clubs}
          members={snapshot.members}
          books={snapshot.books}
          readingLogs={snapshot.readingLogs}
          profiles={snapshot.profiles}
          activeClubId={activeClub?.id || ''}
          activeBookId={activeBook?.id || ''}
          currentUser={currentUser}
          isShellControlled={embedded || Boolean(shellUser?.id)}
          backendMode={clubStore.getBackendMode()}
          onSelectClub={handleSelectClub}
          onSelectBook={setSelectedBookId}
          onSwitchUser={(uid) => clubStore.setActiveUser(uid)}
          onOpenJoinModal={() => setShowJoinClub(true)}
          onOpenAddBookModal={() => setShowAddBook(true)}
          onOpenLibraryBook={(externalId, title) =>
            emitMfeHostEvent(
              { type: 'book-club:open-library-title', payload: { externalLibraryBookId: externalId, title } },
              onHostEvent
            )
          }
        />

        <Box
          sx={{
            display: { xs: 'block', lg: 'none' },
            px: 2,
            py: 1.5,
            bgcolor: '#FFFFFF',
            borderBottom: '1px solid #E4E0D8',
          }}
        >
          <FormControl size="small" fullWidth>
            <InputLabel id="mobile-active-book-label">Current book</InputLabel>
            <Select
              labelId="mobile-active-book-label"
              label="Current book"
              value={activeBook?.id || ''}
              disabled={!activeBook}
              onChange={(event) => setSelectedBookId(event.target.value)}
            >
              {clubBooks.map((book) => (
                <MenuItem key={book.id} value={book.id}>
                  {book.title}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        <ChapterRail
          activeBook={activeBook}
          discussions={activeBookDiscussions}
          messages={snapshot.messages}
          activeDiscussionId={activeDiscussion?.id || ''}
          onSelectDiscussion={(id) => setActiveDiscussionId(id)}
          onOpenNewDiscussionModal={() => setShowNewDiscussion(true)}
        />

        <ChapterChatPane
          club={activeClub}
          book={activeBook}
          discussion={activeDiscussion}
          messages={snapshot.messages}
          profiles={snapshot.profiles}
          members={snapshot.members}
          currentUser={currentUser}
          userReadingLog={userReadingLog}
          onSendMessage={handleSendMessage}
          onOpenNewDiscussionModal={() => setShowNewDiscussion(true)}
          onOpenProgressTab={
            activeClub && onOpenProgress ? () => onOpenProgress(activeClub.id) : undefined
          }
          onJoinClub={handleJoinByClubId}
        />
      </Box>

      {showJoinClub && <JoinClubModal onClose={() => setShowJoinClub(false)} onSubmit={handleJoinByCode} />}

      {showAddBook && activeClub && (
        <AddBookModal clubName={activeClub.name} onClose={() => setShowAddBook(false)} onSubmit={handleAddBook} />
      )}

      {showNewDiscussion && activeBook && (
        <NewDiscussionModal
          book={activeBook}
          onClose={() => setShowNewDiscussion(false)}
          onSubmit={handleCreateDiscussion}
        />
      )}
    </EntryFrame>
  );
}

export default ClubWorkspaceEntry;
