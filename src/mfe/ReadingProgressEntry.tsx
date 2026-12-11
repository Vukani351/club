import { useEffect, useMemo, useState } from 'react';
import { Box, MenuItem, TextField, Typography } from '@mui/material';
import { ReadingProgressView } from '../components/ReadingProgressView';
import type { MfeEntryProps, ReadingStatus } from '../types/bookClub';
import { clubStore, selectActiveBook, selectJoinedClubs } from './clubStore';
import { emitMfeHostEvent } from './mfeContract';
import { EntryFrame } from './EntryFrame';
import { useClubSession } from './useClubSession';

export interface ReadingProgressEntryProps extends MfeEntryProps {
  /** Club whose progress to show. When omitted, a picker lists the user's clubs. */
  clubId?: string;
}

export function ReadingProgressEntry({
  clubId,
  supabaseClient,
  embedded = true,
  onHostEvent,
}: ReadingProgressEntryProps) {
  const { state, currentUser } = useClubSession({ supabaseClient });
  const { snapshot } = state;

  const joinedClubs = useMemo(
    () => selectJoinedClubs(snapshot, currentUser.id),
    [snapshot, currentUser.id]
  );
  const [pickedClubId, setPickedClubId] = useState('');
  const showPicker = !clubId;
  const selectedClubId = clubId || pickedClubId || joinedClubs[0]?.id || '';

  useEffect(() => {
    if (!state.loading && selectedClubId) void clubStore.loadWorkspaceForClub(selectedClubId);
  }, [selectedClubId, state.loading]);

  const club = snapshot.clubs.find((c) => c.id === selectedClubId);
  const book = useMemo(() => selectActiveBook(snapshot, club), [snapshot, club]);

  const handleSaveReadingLog = async (input: {
    clubId: string;
    bookId: string;
    currentChapter: number;
    currentPage: number;
    percentComplete: number;
    status: ReadingStatus;
    notes: string;
  }) => {
    const saved = await clubStore.saveReadingLog({ ...input, userId: currentUser.id });
    emitMfeHostEvent({ type: 'book-club:progress-updated', payload: { readingLog: saved } }, onHostEvent);
  };

  return (
    <EntryFrame embedded={embedded} state={state}>
      {showPicker && (
        <Box sx={{ px: { xs: 2, sm: 3 }, pt: 2 }}>
          {joinedClubs.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              Join or create a club to track reading progress.
            </Typography>
          ) : (
            <TextField
              select
              size="small"
              label="Club"
              value={selectedClubId}
              onChange={(e) => setPickedClubId(e.target.value)}
              sx={{ minWidth: 240 }}
            >
              {joinedClubs.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Box>
      )}

      {(!showPicker || joinedClubs.length > 0) && (
        <ReadingProgressView
          club={club}
          book={book}
          members={snapshot.members}
          profiles={snapshot.profiles}
          readingLogs={snapshot.readingLogs}
          currentUser={currentUser}
          onSaveReadingLog={handleSaveReadingLog}
        />
      )}
    </EntryFrame>
  );
}

export default ReadingProgressEntry;
