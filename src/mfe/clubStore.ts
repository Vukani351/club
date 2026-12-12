import { BookClubRepository } from '../services/bookClubRepository';
import type {
  BackendMode,
  BookClub,
  BookClubSnapshot,
  ChapterDiscussion,
  ClubBook,
  ClubMember,
  DiscussionMessage,
  MfeInitialLibraryBook,
  MfeShellUser,
  ReadingLog,
  UserProfile,
} from '../types/bookClub';

/**
 * Module-level store shared by every MFE entry point (directory, workspace, reading progress).
 *
 * All entries in one page read the same snapshot and share one realtime subscription.
 * The subscription is ref-counted: it starts on the first `attach` and stops when the last
 * entry unmounts.
 */

export const EMPTY_SNAPSHOT: BookClubSnapshot = {
  profiles: [],
  clubs: [],
  members: [],
  books: [],
  discussions: [],
  messages: [],
  readingLogs: [],
};

export interface ClubStoreState {
  snapshot: BookClubSnapshot;
  loading: boolean;
  loadError: string | null;
  isRealtimeConnected: boolean;
  activeUserId: string;
}

type CreateClubInput = Parameters<BookClubRepository['createClub']>[0];
type JoinClubInput = Parameters<BookClubRepository['joinClub']>[0];
type AddBookInput = Parameters<BookClubRepository['addBook']>[0];
type CreateDiscussionInput = Parameters<BookClubRepository['createChapterDiscussion']>[0];
type SendMessageInput = Parameters<BookClubRepository['sendMessage']>[0];
type SaveReadingLogInput = Parameters<BookClubRepository['upsertReadingLog']>[0];

// ---------- pure helpers ----------

/** Append `item` if no entry has its id yet. Keeps the existing entry if one is already present. */
function addIfMissing<T extends { id: string }>(list: T[], item: T, prepend = false): T[] {
  if (list.some((x) => x.id === item.id)) return list;
  return prepend ? [item, ...list] : [...list, item];
}

/** Insert `item`, or replace the entry with the same id. */
function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];
}

export function applyClubCreated(
  snapshot: BookClubSnapshot,
  payload: { club: BookClub; member: ClubMember; book?: ClubBook | null }
): BookClubSnapshot {
  return {
    ...snapshot,
    clubs: addIfMissing(snapshot.clubs, payload.club, true),
    members: addIfMissing(snapshot.members, payload.member),
    books: payload.book ? addIfMissing(snapshot.books, payload.book, true) : snapshot.books,
  };
}

export function applyBookAdded(snapshot: BookClubSnapshot, book: ClubBook): BookClubSnapshot {
  if (snapshot.books.some((b) => b.id === book.id)) return snapshot;
  const demoted =
    book.status === 'current'
      ? snapshot.books.map((b) =>
          b.clubId === book.clubId && b.status === 'current' ? { ...b, status: 'completed' as const } : b
        )
      : snapshot.books;
  return { ...snapshot, books: [book, ...demoted] };
}

/** The club to open when none is selected yet: deep-link hint, then a book match, then the first club. */
export function resolveDefaultClubId(
  snapshot: BookClubSnapshot,
  hints: { initialClubId?: string; initialLibraryBook?: MfeInitialLibraryBook }
): string {
  if (hints.initialClubId) return hints.initialClubId;
  const book = hints.initialLibraryBook;
  if (book) {
    const matched = snapshot.books.find(
      (b) =>
        b.externalLibraryBookId === book.id || b.title.toLowerCase() === book.title.toLowerCase()
    );
    if (matched) return matched.clubId;
  }
  return snapshot.clubs[0]?.id || '';
}

export function selectCurrentUser(state: ClubStoreState): UserProfile {
  return (
    state.snapshot.profiles.find((p) => p.id === state.activeUserId) ||
    state.snapshot.profiles[0] || {
      id: 'guest',
      displayName: 'Guest Reader',
      handle: 'guest',
      avatarColor: '#1E3A8A',
    }
  );
}

export function selectActiveBook(snapshot: BookClubSnapshot, club?: BookClub): ClubBook | undefined {
  if (!club) return undefined;
  return (
    snapshot.books.find((b) => b.clubId === club.id && b.status === 'current') ||
    snapshot.books.find((b) => b.clubId === club.id)
  );
}

export function selectBookDiscussions(
  snapshot: BookClubSnapshot,
  club?: BookClub,
  book?: ClubBook
): ChapterDiscussion[] {
  if (!club || !book) return [];
  return snapshot.discussions.filter((d) => d.clubId === club.id && d.bookId === book.id);
}

export function selectUserReadingLog(
  snapshot: BookClubSnapshot,
  club: BookClub | undefined,
  book: ClubBook | undefined,
  userId: string
): ReadingLog | undefined {
  if (!club || !book) return undefined;
  return snapshot.readingLogs.find(
    (l) => l.clubId === club.id && l.bookId === book.id && l.userId === userId
  );
}

export function selectJoinedClubs(snapshot: BookClubSnapshot, userId: string): BookClub[] {
  const joined = new Set(snapshot.members.filter((m) => m.userId === userId).map((m) => m.clubId));
  return snapshot.clubs.filter((c) => joined.has(c.id));
}

// ---------- store ----------

type Listener = () => void;

class ClubStore {
  private repo: BookClubRepository | null = null;
  private repoClient: unknown = undefined;
  private state: ClubStoreState = {
    snapshot: EMPTY_SNAPSHOT,
    loading: true,
    loadError: null,
    isRealtimeConnected: false,
    activeUserId: '',
  };
  private listeners = new Set<Listener>();
  private attachCount = 0;
  private teardownRealtime: (() => void) | null = null;
  /** Bumped on every start/stop so late fetch results from a previous session are ignored. */
  private generation = 0;
  private bookRequestGeneration = 0;
  private loadedWorkspaceClubId: string | null = null;
  private shellKey = '';

  // Bound arrow functions so they can be passed straight to useSyncExternalStore.
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): ClubStoreState => this.state;

  getBackendMode = (): BackendMode => this.repo?.getMode() ?? 'local_preview';

  /**
   * Register an entry point. Returns a detach function to call on unmount.
   * The first attach loads the snapshot and opens realtime; later attaches reuse both.
   */
  attach = (supabaseClient: unknown): (() => void) => {
    const clientChanged = !this.repo || this.repoClient !== supabaseClient;
    if (clientChanged) {
      this.teardownRealtimeConnection();
      this.repo = new BookClubRepository(supabaseClient);
      this.repoClient = supabaseClient;
      this.shellKey = '';
    }

    this.attachCount += 1;
    if (!this.teardownRealtime) this.start();

    return () => {
      this.attachCount -= 1;
      if (this.attachCount === 0) this.stop();
    };
  };

  /** Keep the store's active user and the Supabase profile in line with the shell user. */
  syncShellUser = (user?: MfeShellUser): void => {
    if (!user?.id) return;
    const key = [user.id, user.displayName, user.handle ?? '', user.avatarColor ?? ''].join('|');
    if (key === this.shellKey) return;
    this.shellKey = key;
    this.setState({ activeUserId: user.id });

    const repo = this.repo;
    if (!repo) return;
    void repo
      .upsertProfile({
        id: user.id,
        displayName: user.displayName,
        handle: user.handle,
        avatarColor: user.avatarColor,
      })
      .then((profile) => {
        this.updateSnapshot((s) => ({ ...s, profiles: upsertById(s.profiles, profile) }));
      })
      .catch(() => {});
  };

  setActiveUser = (userId: string): void => {
    this.setState({ activeUserId: userId });
  };

  // ----- mutations: each updates the snapshot and returns the saved record -----

  createClub = async (input: CreateClubInput) => {
    const result = await this.requireRepo().createClub(input);
    this.updateSnapshot((s) => applyClubCreated(s, result));
    return result;
  };

  joinClub = async (input: JoinClubInput) => {
    const result = await this.requireRepo().joinClub(input);
    this.updateSnapshot((s) => ({ ...s, members: addIfMissing(s.members, result.member) }));
    return result;
  };

  addBook = async (input: AddBookInput) => {
    const book = await this.requireRepo().addBook(input);
    this.updateSnapshot((s) => applyBookAdded(s, book));
    return book;
  };

  createDiscussion = async (input: CreateDiscussionInput) => {
    const discussion = await this.requireRepo().createChapterDiscussion(input);
    this.updateSnapshot((s) => ({ ...s, discussions: addIfMissing(s.discussions, discussion) }));
    return discussion;
  };

  sendMessage = async (input: SendMessageInput) => {
    const message = await this.requireRepo().sendMessage(input);
    this.updateSnapshot((s) => ({ ...s, messages: addIfMissing(s.messages, message) }));
    return message;
  };

  saveReadingLog = async (input: SaveReadingLogInput) => {
    const saved = await this.requireRepo().upsertReadingLog(input);
    this.updateSnapshot((s) => ({ ...s, readingLogs: upsertById(s.readingLogs, saved) }));
    return saved;
  };

  loadBooksForClub = async (clubId: string): Promise<void> => {
    if (this.state.snapshot.books.some((book) => book.clubId === clubId)) return;

    const requestGeneration = ++this.bookRequestGeneration;
    this.setState({
      snapshot: { ...this.state.snapshot, books: [] },
      loadError: null,
    });

    try {
      const books = await this.requireRepo().fetchClubBooks(clubId);
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.updateSnapshot((snapshot) => ({ ...snapshot, books }));
    } catch (err: unknown) {
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.setState({
        loadError: err instanceof Error ? err.message : 'Unable to load books for this club',
      });
    }
  };

  loadWorkspaceForClub = async (clubId: string): Promise<void> => {
    const requestGeneration = ++this.bookRequestGeneration;
    this.setState({ loadError: null });

    try {
      const workspace = await this.requireRepo().fetchClubWorkspace(clubId);
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.loadedWorkspaceClubId = clubId;
      this.updateSnapshot((snapshot) => ({ ...snapshot, ...workspace }));
    } catch (err: unknown) {
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.setState({
        loadError: err instanceof Error ? err.message : 'Unable to load this club workspace',
      });
    }
  };

  loadCurrentClubBooks = async (): Promise<void> => {
    const requestGeneration = ++this.bookRequestGeneration;
    this.setState({ loadError: null });

    try {
      const books = await this.requireRepo().fetchCurrentClubBooks();
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.updateSnapshot((snapshot) => ({ ...snapshot, books }));
    } catch (err: unknown) {
      if (requestGeneration !== this.bookRequestGeneration) return;
      this.setState({
        loadError: err instanceof Error ? err.message : 'Unable to load current club books',
      });
    }
  };

  // ----- internals -----

  private setState(patch: Partial<ClubStoreState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private updateSnapshot(update: (snapshot: BookClubSnapshot) => BookClubSnapshot): void {
    this.setState({ snapshot: update(this.state.snapshot) });
  }

  private requireRepo(): BookClubRepository {
    if (!this.repo) throw new Error('Book club store is not attached to a Supabase client');
    return this.repo;
  }

  private teardownRealtimeConnection(): void {
    this.teardownRealtime?.();
    this.teardownRealtime = null;
  }

  private start(): void {
    const repo = this.requireRepo();
    const generation = ++this.generation;
    this.setState({ loading: true, loadError: null });

    void repo
      .fetchSnapshot()
      .then((data) => {
        if (generation !== this.generation) return;
        const workspace = this.loadedWorkspaceClubId
          ? {
              books: this.state.snapshot.books,
              discussions: this.state.snapshot.discussions,
              messages: this.state.snapshot.messages,
              readingLogs: this.state.snapshot.readingLogs,
            }
          : {};
        this.setState({
          snapshot: { ...data, ...workspace },
          loading: false,
          activeUserId: this.state.activeUserId || data.profiles[0]?.id || '',
        });
      })
      .catch((err: unknown) => {
        if (generation !== this.generation) return;
        this.setState({
          loading: false,
          loadError: err instanceof Error ? err.message : 'Unable to load book club data',
        });
      });

    this.teardownRealtime = repo.subscribe({
      onConnectionChange: (connected) => this.setState({ isRealtimeConnected: connected }),
      onSnapshot: (snap) => this.setState({ snapshot: snap }),
      onProfileUpserted: (profile) =>
        this.updateSnapshot((s) => ({ ...s, profiles: upsertById(s.profiles, profile) })),
      onClubCreated: (payload) => this.updateSnapshot((s) => applyClubCreated(s, payload)),
      onMemberJoined: ({ member }) =>
        this.updateSnapshot((s) => ({ ...s, members: addIfMissing(s.members, member) })),
      onBookAdded: (book) => this.updateSnapshot((s) => applyBookAdded(s, book)),
      onDiscussionCreated: (discussion) =>
        this.updateSnapshot((s) => ({ ...s, discussions: addIfMissing(s.discussions, discussion) })),
      onMessageCreated: (message) =>
        this.updateSnapshot((s) => ({ ...s, messages: addIfMissing(s.messages, message) })),
      onReadingLogUpdated: (log) =>
        this.updateSnapshot((s) => ({ ...s, readingLogs: upsertById(s.readingLogs, log) })),
    });
  }

  private stop(): void {
    this.generation += 1;
    this.bookRequestGeneration += 1;
    this.teardownRealtimeConnection();
    this.setState({ isRealtimeConnected: false });
  }
}

export const clubStore = new ClubStore();
