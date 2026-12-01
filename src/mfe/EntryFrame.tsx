import type { ReactNode } from 'react';
import { Box, Button, CssBaseline, Paper, Skeleton, Stack, ThemeProvider, Typography } from '@mui/material';
import { folioMuiTheme } from '../theme/muiTheme';
import type { ClubStoreState } from './clubStore';

interface EntryFrameProps {
  embedded?: boolean;
  state: ClubStoreState;
  children: ReactNode;
}

export function EntryFrame({ embedded = true, state, children }: EntryFrameProps) {
  return (
    <ThemeProvider theme={folioMuiTheme}>
      {!embedded && <CssBaseline />}
      {state.loading ? (
        <Box sx={{ height: '100%', minHeight: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4 }}>
          <Stack spacing={1.5} sx={{ width: '100%', maxWidth: 420 }}>
            <Skeleton variant="text" width={160} height={32} />
            <Skeleton variant="rounded" height={96} />
            <Skeleton variant="rounded" height={96} />
          </Stack>
        </Box>
      ) : state.loadError ? (
        <Box sx={{ height: '100%', minHeight: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4 }}>
          <Paper variant="outlined" sx={{ maxWidth: 420, p: 3, textAlign: 'center', borderRadius: 2 }}>
            <Typography variant="h6" sx={{ fontFamily: 'var(--font-display)' }}>
              Could not load Book Club
            </Typography>
            <Typography variant="body2" color="error" sx={{ mt: 1 }}>
              {state.loadError}
            </Typography>
            <Button variant="contained" size="small" onClick={() => window.location.reload()} sx={{ mt: 2 }}>
              Retry Connection
            </Button>
          </Paper>
        </Box>
      ) : (
        <Box
          sx={{
            height: embedded ? '100%' : '100vh',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            bgcolor: 'background.default',
            color: 'text.primary',
            overflow: 'hidden',
          }}
        >
          {children}
        </Box>
      )}
    </ThemeProvider>
  );
}
