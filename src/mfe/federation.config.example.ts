/**
 * Ready-to-use @module-federation/vite configuration for your parent
 * Library Shell application consuming Book Club.
 *
 * Remote entry emitted by this MFE:
 *   /assets/remoteEntry.js  (name: "book_club_mfe")
 *
 * Exposed modules:
 *   - book_club_mfe/BookClubMfe   (React component - default & named export)
 *   - book_club_mfe/mount         (Imperative mountBookClubMfe helper)
 *   - book_club_mfe/supabaseClient
 *   - book_club_mfe/types
 */
export const FEDERATION_SNIPPET = `// 1. In your Library Shell's vite.config.ts:
import { federation } from '@module-federation/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: 'library_shell',
      remotes: {
        book_club_mfe: {
          type: 'module',
          name: 'book_club_mfe',
          entry: 'http://localhost:3001/assets/remoteEntry.js',
        },
      },
      shared: {
        react: { singleton: true },
        'react-dom': { singleton: true },
        '@mui/material': { singleton: true },
        '@emotion/react': { singleton: true },
        '@emotion/styled': { singleton: true },
        '@supabase/supabase-js': { singleton: true },
      },
    }),
  ],
});

// 2. Inside a route or drawer in your Library Shell:
import React, { Suspense } from 'react';
import { Box, Typography } from '@mui/material';
import { supabase } from '@/lib/supabase';

const BookClubMfe = React.lazy(() => import('book_club_mfe/BookClubMfe'));

export function LibraryBookClubPage({ user, activeCatalogBook }: any) {
  return (
    <Suspense fallback={<Box sx={{ p: 4 }}><Typography>Loading Book Club…</Typography></Box>}>
      <BookClubMfe
        shellUser={{ id: user.id, displayName: user.name }}
        supabaseClient={supabase}
        initialLibraryBook={activeCatalogBook}
        onHostEvent={(event) => {
          if (event.type === 'book-club:open-library-title') {
            console.log('Navigate in shell to book:', event.payload.externalLibraryBookId);
          }
        }}
      />
    </Suspense>
  );
}`;
