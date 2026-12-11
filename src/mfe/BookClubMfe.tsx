import { useCallback, useEffect, useRef, useState } from 'react';
import { AppBar, Box, Button, CssBaseline, Tab, Tabs, ThemeProvider, Toolbar, Typography } from '@mui/material';
import type { MfeHostEvent, MfeShellProps, MfeWorkspaceTab } from '../types/bookClub';
import { folioMuiTheme } from '../theme/muiTheme';
import { SupabaseConfigView } from '../components/SupabaseConfigView';
import { clubStore, resolveDefaultClubId } from './clubStore';
import { ClubDirectoryEntry } from './ClubDirectoryEntry';
import { ClubWorkspaceEntry } from './ClubWorkspaceEntry';
import { ReadingProgressEntry } from './ReadingProgressEntry';
import { useClubSession } from './useClubSession';

/**
 * Standalone harness: the top bar and tabs around the three screen entries.
 * Used by the dev app (`App.tsx`) and by hosts that want the full club app in one widget.
 * Shell hosts should mount `ClubDirectoryEntry`, `ClubWorkspaceEntry` or `ReadingProgressEntry` directly.
 */
export function BookClubMfe({
  shellUser,
  supabaseClient,
  initialClubId,
  initialLibraryBook,
  embedded = true,
  onHostEvent,
}: MfeShellProps) {
  const { state } = useClubSession({ supabaseClient });

  const [activeTab, setActiveTab] = useState<MfeWorkspaceTab>('discussions');
  const [activeClubId, setActiveClubId] = useState<string>(initialClubId || '');
  const libraryBookLookupStarted = useRef(false);

  // Choose a default club once the snapshot has loaded.
  useEffect(() => {
    if (state.loading) return;
    if (initialLibraryBook && !initialClubId && !libraryBookLookupStarted.current) {
      libraryBookLookupStarted.current = true;
      void clubStore.loadCurrentClubBooks();
      return;
    }
    setActiveClubId((prev) => prev || resolveDefaultClubId(state.snapshot, { initialClubId, initialLibraryBook }));
  }, [state.loading, state.snapshot, initialClubId, initialLibraryBook]);

  // Entries report club changes here so the tab shell stays in sync with them.
  const handleHostEvent = useCallback(
    (event: MfeHostEvent) => {
      if (event.type === 'book-club:club-opened') {
        setActiveClubId(event.payload.clubId);
        setActiveTab('discussions');
      } else if (event.type === 'book-club:club-changed') {
        setActiveClubId(event.payload.clubId);
      }
      onHostEvent?.(event);
    },
    [onHostEvent]
  );

  const entryProps = { shellUser, supabaseClient, embedded: true, onHostEvent: handleHostEvent };

  return (
    <ThemeProvider theme={folioMuiTheme}>
      {!embedded && <CssBaseline />}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          bgcolor: 'background.default',
          color: 'text.primary',
          height: embedded ? '100%' : { xs: 'auto', lg: '100vh' },
          minHeight: embedded ? 720 : '100vh',
          border: embedded ? '1px solid #E4E0D8' : 'none',
          borderRadius: embedded ? 2 : 0,
          overflow: embedded ? 'hidden' : 'visible',
        }}
      >
        <AppBar
          position="static"
          color="inherit"
          elevation={0}
          sx={{ bgcolor: '#FFFFFF', borderBottom: '1px solid #E4E0D8', flexShrink: 0 }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', gap: 4, minHeight: 56, px: { xs: 2, sm: 3 } }}>
            <Typography
              component="button"
              type="button"
              onClick={() => setActiveTab('discussions')}
              sx={{
                fontFamily: 'var(--font-display)',
                fontSize: 20,
                fontWeight: 600,
                letterSpacing: '-0.02em',
                color: 'text.primary',
                background: 'none',
                border: 'none',
                p: 0,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              Book Club
            </Typography>

            <Tabs
              value={activeTab}
              onChange={(_e, val) => setActiveTab(val as MfeWorkspaceTab)}
              variant="scrollable"
              scrollButtons="auto"
              aria-label="Book Club Views"
              sx={{ minHeight: 48 }}
            >
              <Tab value="discussions" label="Discussions" />
              <Tab value="progress" label="Reading Progress" />
              <Tab value="directory" label="Club Directory" />
              <Tab value="config" label="Supabase Config" />
            </Tabs>

            {/* The directory owns club creation, so this switches to it */}
            <Button variant="contained" size="small" onClick={() => setActiveTab('directory')} sx={{ flexShrink: 0 }}>
              New Club
            </Button>
          </Toolbar>
        </AppBar>

        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {activeTab === 'discussions' && (
            <ClubWorkspaceEntry
              {...entryProps}
              clubId={activeClubId}
              onOpenProgress={(clubId) => {
                setActiveClubId(clubId);
                setActiveTab('progress');
              }}
            />
          )}

          {activeTab === 'progress' && <ReadingProgressEntry {...entryProps} clubId={activeClubId || undefined} />}

          {activeTab === 'directory' && (
            <ClubDirectoryEntry {...entryProps} initialLibraryBook={initialLibraryBook} />
          )}

          {activeTab === 'config' && (
            <SupabaseConfigView
              backendMode={clubStore.getBackendMode()}
              isRealtimeConnected={state.isRealtimeConnected}
            />
          )}
        </Box>
      </Box>
    </ThemeProvider>
  );
}

export default BookClubMfe;
