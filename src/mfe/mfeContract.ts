import type { MfeHostEvent } from '../types/bookClub';

export const MFE_MANIFEST = {
  id: 'book-club-mfe',
  name: 'Book Club',
  exposes: {
    './BookClubMfe': './src/mfe/BookClubMfe.tsx',
    './ClubDirectoryEntry': './src/mfe/ClubDirectoryEntry.tsx',
    './ClubWorkspaceEntry': './src/mfe/ClubWorkspaceEntry.tsx',
    './ReadingProgressEntry': './src/mfe/ReadingProgressEntry.tsx',
    './mountEntries': './src/mfe/mountEntries.tsx',
    './supabaseClient': './src/lib/supabase.ts',
    './types': './src/types/bookClub.ts',
  },
  customEvents: [
    'book-club:club-opened',
    'book-club:club-changed',
    'book-club:discussion-created',
    'book-club:progress-updated',
    'book-club:open-library-title',
  ],
} as const;

export function emitMfeHostEvent(
  event: MfeHostEvent,
  onHostEvent?: (event: MfeHostEvent) => void
): void {
  onHostEvent?.(event);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(event.type, {
        detail: event.payload,
        bubbles: true,
        composed: true,
      })
    );
  }
}
