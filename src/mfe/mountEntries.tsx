import { createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import { ClubDirectoryEntry, type ClubDirectoryEntryProps } from './ClubDirectoryEntry';
import { ClubWorkspaceEntry, type ClubWorkspaceEntryProps } from './ClubWorkspaceEntry';
import { ReadingProgressEntry, type ReadingProgressEntryProps } from './ReadingProgressEntry';

/**
 * Imperative mount helpers for hosts that render with a different React version.
 *
 * The host calls one of these with a DOM container. The club renders into it with its own
 * react-dom, so its hooks never run under the host's React. Each entry has the same
 * `{ update, unmount }` handle.
 *
 * Entries already wrap themselves in the club's ThemeProvider (EntryFrame). The helpers add
 * the Emotion cache under a unique key, so the club's styles don't collide with the host's.
 */

const emotionCache = createCache({ key: 'folio-circle' });

export interface MountedEntry<P> {
  /** Merge new props into the entry and re-render. */
  update: (nextProps: Partial<P>) => void;
  /** Unmount the entry and release its React root. */
  unmount: () => void;
}

function mountEntry<P extends object>(
  Entry: ComponentType<P>,
  container: HTMLElement,
  initialProps: P
): MountedEntry<P> {
  const root: Root = createRoot(container);
  let currentProps = initialProps;

  const render = () => {
    root.render(
      createElement(CacheProvider, { value: emotionCache }, createElement(Entry, currentProps))
    );
  };

  render();

  return {
    update: (nextProps) => {
      currentProps = { ...currentProps, ...nextProps } as P;
      render();
    },
    unmount: () => {
      root.unmount();
    },
  };
}

export function mountClubDirectoryEntry(
  container: HTMLElement,
  props: ClubDirectoryEntryProps = {}
): MountedEntry<ClubDirectoryEntryProps> {
  return mountEntry(ClubDirectoryEntry, container, props);
}

export function mountClubWorkspaceEntry(
  container: HTMLElement,
  props: ClubWorkspaceEntryProps = {}
): MountedEntry<ClubWorkspaceEntryProps> {
  return mountEntry(ClubWorkspaceEntry, container, props);
}

export function mountReadingProgressEntry(
  container: HTMLElement,
  props: ReadingProgressEntryProps = {}
): MountedEntry<ReadingProgressEntryProps> {
  return mountEntry(ReadingProgressEntry, container, props);
}
