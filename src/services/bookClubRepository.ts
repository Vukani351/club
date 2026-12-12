import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getAuthenticatedSupabaseUser, getSupabaseClient, type Database } from '../lib/supabase';
import type {
  BackendMode,
  BookClub,
  BookClubSnapshot,
  ChapterDiscussion,
  ClubBook,
  ClubMember,
  DiscussionMessage,
  ReadingLog,
  ReadingStatus,
  UserProfile,
} from '../types/bookClub';

export interface RepositoryCallbacks {
  onSnapshot?: (snapshot: BookClubSnapshot) => void;
  onProfileUpserted?: (profile: UserProfile) => void;
  onClubCreated?: (payload: { club: BookClub; member: ClubMember; book?: ClubBook | null }) => void;
  onMemberJoined?: (payload: { club?: BookClub; member: ClubMember }) => void;
  onBookAdded?: (book: ClubBook) => void;
  onDiscussionCreated?: (discussion: ChapterDiscussion) => void;
  onMessageCreated?: (message: DiscussionMessage) => void;
  onReadingLogUpdated?: (log: ReadingLog) => void;
  onConnectionChange?: (connected: boolean) => void;
}

const STORAGE_KEY = 'book-club-mfe-snapshot-v1';
const CHANNEL_NAME = 'book-club-mfe-sync';

function createEmptySnapshot(): BookClubSnapshot {
  return {
    profiles: [],
    clubs: [],
    members: [],
    books: [],
    discussions: [],
    messages: [],
    readingLogs: [],
  };
}
function readLocalSnapshot(): BookClubSnapshot {
  if (typeof window === 'undefined') return createEmptySnapshot();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as BookClubSnapshot) : createEmptySnapshot();
  } catch {
    return createEmptySnapshot();
  }
}

function writeLocalSnapshot(snapshot: BookClubSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function mapProfileRow(row: Database['public']['Tables']['profiles']['Row']): UserProfile {
  const handle =
    row.display_name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'reader';
  return {
    id: row.id,
    displayName: row.display_name,
    handle,
    avatarColor: '#1E3A8A',
    phone: row.phone,
    avatarUrl: row.avatar_url,
    userRole: row.user_role,
  };
}

function mapClubRow(row: Database['public']['Tables']['book_clubs']['Row']): BookClub {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    inviteCode: row.invite_code,
    visibility: row.visibility,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function mapMemberRow(row: Database['public']['Tables']['club_members']['Row']): ClubMember {
  return {
    id: row.id,
    clubId: row.club_id,
    userId: row.user_id,
    role: row.role,
    joinedAt: row.joined_at,
  };
}

function mapBookRow(row: Database['public']['Tables']['club_books']['Row']): ClubBook {
  return {
    id: row.id,
    clubId: row.club_id,
    externalLibraryBookId: row.external_library_book_id,
    title: row.title,
    author: row.author,
    totalChapters: row.total_chapters,
    totalPages: row.total_pages,
    coverUrl: row.cover_url,
    synopsis: row.synopsis,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function mapDiscussionRow(row: Database['public']['Tables']['chapter_discussions']['Row']): ChapterDiscussion {
  return {
    id: row.id,
    clubId: row.club_id,
    bookId: row.book_id,
    chapterNumber: row.chapter_number,
    chapterTitle: row.chapter_title,
    title: row.title,
    openingPrompt: row.opening_prompt,
    isSpoilerGuarded: row.is_spoiler_guarded,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessageRow(row: Database['public']['Tables']['discussion_messages']['Row']): DiscussionMessage {
  return {
    id: row.id,
    discussionId: row.discussion_id,
    clubId: row.club_id,
    userId: row.user_id,
    body: row.body,
    quoteExcerpt: row.quote_excerpt,
    pageReference: row.page_reference,
    replyToId: row.reply_to_id,
    createdAt: row.created_at,
  };
}

function mapLogRow(row: Database['public']['Tables']['reading_logs']['Row']): ReadingLog {
  return {
    id: row.id,
    clubId: row.club_id,
    bookId: row.book_id,
    userId: row.user_id,
    currentChapter: row.current_chapter,
    currentPage: row.current_page,
    percentComplete: Number(row.percent_complete),
    status: row.status,
    notes: row.notes,
    updatedAt: row.updated_at,
  };
}

export class BookClubRepository {
  private supabase: SupabaseClient<Database> | null;
  private realtimeChannel: RealtimeChannel | null = null;
  private broadcastChannel: BroadcastChannel | null = null;

  constructor(injectedSupabase?: unknown) {
    this.supabase = (injectedSupabase as SupabaseClient<Database> | undefined) || getSupabaseClient();
    if (!this.supabase && typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    }
  }

  public getMode(): BackendMode {
    return this.supabase ? 'supabase' : 'local_preview';
  }

  public getSupabase(): SupabaseClient<Database> | null {
    return this.supabase;
  }

  private emitLocalEvent(type: string, payload: unknown): void {
    this.broadcastChannel?.postMessage({ type, payload });
  }

  public async fetchSnapshot(): Promise<BookClubSnapshot> {
    if (this.supabase) {
      const [profilesRes, clubsRes, membersRes] = await Promise.all([
        this.supabase.from('profiles').select('*'),
        this.supabase.from('book_clubs').select('*').order('created_at', { ascending: false }),
        this.supabase.from('club_members').select('*'),
      ]);

      if (clubsRes.error) throw clubsRes.error;

      return {
        profiles: (profilesRes.data || []).map(mapProfileRow),
        clubs: (clubsRes.data || []).map(mapClubRow),
        members: (membersRes.data || []).map(mapMemberRow),
        books: [],
        discussions: [],
        messages: [],
        readingLogs: [],
      };
    }

    return readLocalSnapshot();
  }

  public async fetchClubWorkspace(clubId: string): Promise<
    Pick<BookClubSnapshot, 'books' | 'discussions' | 'messages' | 'readingLogs'>
  > {
    if (!this.supabase) {
      const snapshot = readLocalSnapshot();
      return {
        books: snapshot.books.filter(
          (book) =>
            book.clubId === clubId &&
            (book.status === 'current' || book.status === 'upcoming')
        ),
        discussions: snapshot.discussions.filter((discussion) => discussion.clubId === clubId),
        messages: snapshot.messages.filter((message) => message.clubId === clubId),
        readingLogs: snapshot.readingLogs.filter((log) => log.clubId === clubId),
      };
    }

    const [booksRes, discussionsRes, messagesRes, logsRes] = await Promise.all([
      this.supabase
        .from('club_books')
        .select('*')
        .eq('club_id', clubId)
        .in('status', ['current', 'upcoming'])
        .order('created_at', { ascending: false }),
      this.supabase
        .from('chapter_discussions')
        .select('*')
        .eq('club_id', clubId)
        .order('chapter_number', { ascending: true }),
      this.supabase
        .from('discussion_messages')
        .select('*')
        .eq('club_id', clubId)
        .order('created_at', { ascending: true }),
      this.supabase.from('reading_logs').select('*').eq('club_id', clubId),
    ]);

    const error =
      booksRes.error || discussionsRes.error || messagesRes.error || logsRes.error;
    if (error) throw error;

    const books = (booksRes.data || []).map(mapBookRow);
    const discussions = (discussionsRes.data || []).map(mapDiscussionRow);
    const loadedBookIds = new Set(books.map((book) => book.id));
    const missingBookIds = [...new Set(discussions.map((discussion) => discussion.bookId))]
      .filter((bookId) => !loadedBookIds.has(bookId));

    if (missingBookIds.length > 0) {
      const { data: missingBooks, error: missingBooksError } = await this.supabase
        .from('club_books')
        .select('*')
        .eq('club_id', clubId)
        .in('id', missingBookIds);

      if (missingBooksError) throw missingBooksError;
      books.push(...(missingBooks || []).map(mapBookRow));
    }

    return {
      books,
      discussions,
      messages: (messagesRes.data || []).map(mapMessageRow),
      readingLogs: (logsRes.data || []).map(mapLogRow),
    };
  }

  public async fetchClubBooks(clubId: string): Promise<ClubBook[]> {
    if (!this.supabase) {
      return readLocalSnapshot().books.filter(
        (book) =>
          book.clubId === clubId &&
          (book.status === 'current' || book.status === 'upcoming')
      );
    }

    const { data, error } = await this.supabase
      .from('club_books')
      .select('*')
      .eq('club_id', clubId)
      .in('status', ['current', 'upcoming'])
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapBookRow);
  }

  public async fetchCurrentClubBooks(): Promise<ClubBook[]> {
    if (!this.supabase) {
      return readLocalSnapshot().books.filter(
        (book) => book.status === 'current' || book.status === 'upcoming'
      );
    }

    const { data, error } = await this.supabase
      .from('club_books')
      .select('*')
      .in('status', ['current', 'upcoming'])
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapBookRow);
  }

  public subscribe(callbacks: RepositoryCallbacks): () => void {
    if (this.supabase) {
      const channel = this.supabase
        .channel('book-club-realtime')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chapter_discussions' },
          (payload) => {
            callbacks.onDiscussionCreated?.(
              mapDiscussionRow(payload.new as Database['public']['Tables']['chapter_discussions']['Row'])
            );
          }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'discussion_messages' },
          (payload) => {
            callbacks.onMessageCreated?.(
              mapMessageRow(payload.new as Database['public']['Tables']['discussion_messages']['Row'])
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'reading_logs' },
          (payload) => {
            if (payload.new) {
              callbacks.onReadingLogUpdated?.(
                mapLogRow(payload.new as Database['public']['Tables']['reading_logs']['Row'])
              );
            }
          }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'club_members' },
          (payload) => {
            callbacks.onMemberJoined?.({
              member: mapMemberRow(payload.new as Database['public']['Tables']['club_members']['Row']),
            });
          }
        )
        .subscribe((status) => {
          callbacks.onConnectionChange?.(status === 'SUBSCRIBED');
        });

      this.realtimeChannel = channel;
      return () => {
        if (this.realtimeChannel && this.supabase) {
          void this.supabase.removeChannel(this.realtimeChannel);
        }
      };
    }

    // Pure-Vite multi-tab browser synchronization via BroadcastChannel
    callbacks.onConnectionChange?.(true);
    const bc = this.broadcastChannel;
    if (!bc) return () => {};

    const handleMessage = (event: MessageEvent<{ type: string; payload: unknown }>) => {
      const { type, payload } = event.data || {};
      switch (type) {
        case 'profile:upserted':
          callbacks.onProfileUpserted?.(payload as UserProfile);
          break;
        case 'club:created':
          callbacks.onClubCreated?.(payload as { club: BookClub; member: ClubMember; book?: ClubBook | null });
          break;
        case 'member:joined':
          callbacks.onMemberJoined?.(payload as { club?: BookClub; member: ClubMember });
          break;
        case 'book:added':
          callbacks.onBookAdded?.(payload as ClubBook);
          break;
        case 'discussion:created':
          callbacks.onDiscussionCreated?.(payload as ChapterDiscussion);
          break;
        case 'message:created':
          callbacks.onMessageCreated?.(payload as DiscussionMessage);
          break;
        case 'reading_log:updated':
          callbacks.onReadingLogUpdated?.(payload as ReadingLog);
          break;
        default:
          break;
      }
    };

    bc.addEventListener('message', handleMessage);
    return () => {
      bc.removeEventListener('message', handleMessage);
    };
  }

  public async upsertProfile(input: {
    id?: string;
    displayName: string;
    handle?: string;
    avatarColor?: string;
    bio?: string;
  }): Promise<UserProfile> {
    if (this.supabase) {
      if (!input.id) throw new Error('Authenticated user ID required for Supabase profile');
      const { data, error } = await this.supabase
        .from('profiles')
        .upsert({
          id: input.id,
          display_name: input.displayName,
        })
        .select()
        .single();
      if (error) throw error;
      const profile = mapProfileRow(data);
      return {
        ...profile,
        handle: input.handle?.trim() || profile.handle,
        avatarColor: input.avatarColor || '#1E3A8A',
        bio: input.bio,
      };
    }

    const snap = readLocalSnapshot();
    const existing = input.id ? snap.profiles.find((p) => p.id === input.id) : undefined;
    if (existing) {
      existing.displayName = input.displayName.trim();
      if (input.handle?.trim()) existing.handle = input.handle.trim();
      if (input.avatarColor) existing.avatarColor = input.avatarColor;
      if (input.bio !== undefined) existing.bio = input.bio;
      writeLocalSnapshot(snap);
      this.emitLocalEvent('profile:upserted', existing);
      return existing;
    }

    const created: UserProfile = {
      id: input.id || generateId('user'),
      displayName: input.displayName.trim(),
      handle:
        input.handle?.trim() ||
        input.displayName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Math.floor(Math.random() * 90 + 10),
      avatarColor: input.avatarColor || '#1E3A8A',
      bio: input.bio || '',
    };
    snap.profiles.push(created);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('profile:upserted', created);
    return created;
  }

  public async createClub(input: {
    name: string;
    description: string;
    visibility: 'public' | 'private';
    createdBy: string;
    initialBook?: {
      title: string;
      author: string;
      totalChapters: number;
      totalPages: number;
      coverUrl?: string;
      externalLibraryBookId?: string;
    };
  }): Promise<{ club: BookClub; member: ClubMember; book?: ClubBook | null }> {
    if (this.supabase) {
      const user = await getAuthenticatedSupabaseUser(this.supabase);

      const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`;
      const { data: clubRow, error: clubErr } = await this.supabase
        .from('book_clubs')
        .insert({
          name: input.name,
          slug,
          description: input.description,
          visibility: input.visibility,
          created_by: user.id,
        })
        .select()
        .single();
      if (clubErr) throw clubErr;

      const { data: memRow, error: memErr } = await this.supabase
        .from('club_members')
        .insert({ club_id: clubRow.id, user_id: user.id, role: 'host' })
        .select()
        .single();
      if (memErr) throw memErr;

      let book: ClubBook | null = null;
      if (input.initialBook?.title.trim()) {
        const { data: bookRow, error: bookErr } = await this.supabase
          .from('club_books')
          .insert({
            club_id: clubRow.id,
            title: input.initialBook.title,
            author: input.initialBook.author,
            total_chapters: input.initialBook.totalChapters,
            total_pages: input.initialBook.totalPages,
            cover_url: input.initialBook.coverUrl || null,
            external_library_book_id: input.initialBook.externalLibraryBookId || null,
            status: 'current',
            created_by: user.id,
          })
          .select()
          .single();
        if (bookErr) throw bookErr;
        book = mapBookRow(bookRow);
      }

      return {
        club: mapClubRow(clubRow),
        member: mapMemberRow(memRow),
        book,
      };
    }

    const snap = readLocalSnapshot();
    const now = new Date().toISOString();
    const club: BookClub = {
      id: generateId('club'),
      name: input.name.trim(),
      slug: `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`,
      description: input.description.trim() || 'A collaborative reading circle.',
      inviteCode: Math.random().toString(36).slice(2, 10).toUpperCase(),
      visibility: input.visibility,
      createdBy: input.createdBy,
      createdAt: now,
    };
    const member: ClubMember = {
      id: generateId('mem'),
      clubId: club.id,
      userId: input.createdBy,
      role: 'host',
      joinedAt: now,
    };
    let book: ClubBook | null = null;
    if (input.initialBook?.title.trim()) {
      book = {
        id: generateId('book'),
        clubId: club.id,
        externalLibraryBookId: input.initialBook.externalLibraryBookId || null,
        title: input.initialBook.title.trim(),
        author: input.initialBook.author.trim() || 'Unknown Author',
        totalChapters: Math.max(1, Number(input.initialBook.totalChapters) || 12),
        totalPages: Math.max(1, Number(input.initialBook.totalPages) || 320),
        coverUrl: input.initialBook.coverUrl || null,
        synopsis: '',
        status: 'current',
        createdBy: input.createdBy,
        createdAt: now,
      };
      snap.books.unshift(book);
    }

    snap.clubs.unshift(club);
    snap.members.push(member);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('club:created', { club, member, book });
    return { club, member, book };
  }

  public async joinClub(input: {
    inviteCode?: string;
    clubId?: string;
    userId: string;
  }): Promise<{ club: BookClub; member: ClubMember }> {
    if (this.supabase) {
      let query = this.supabase.from('book_clubs').select('*');
      if (input.clubId) {
        query = query.eq('id', input.clubId);
      } else if (input.inviteCode) {
        query = query.eq('invite_code', input.inviteCode.trim().toUpperCase());
      }
      const { data: clubRow, error: clubErr } = await query.single();
      if (clubErr) throw clubErr;

      const { data: memRow, error: memErr } = await this.supabase
        .from('club_members')
        .upsert(
          { club_id: clubRow.id, user_id: input.userId, role: 'member' },
          { onConflict: 'club_id,user_id' }
        )
        .select()
        .single();
      if (memErr) throw memErr;

      return { club: mapClubRow(clubRow), member: mapMemberRow(memRow) };
    }

    const snap = readLocalSnapshot();
    const club = input.clubId
      ? snap.clubs.find((c) => c.id === input.clubId)
      : snap.clubs.find((c) => c.inviteCode.toUpperCase() === (input.inviteCode || '').trim().toUpperCase());

    if (!club) {
      throw new Error('No matching book club found for that invite code');
    }

    const existing = snap.members.find((m) => m.clubId === club.id && m.userId === input.userId);
    if (existing) return { club, member: existing };

    const member: ClubMember = {
      id: generateId('mem'),
      clubId: club.id,
      userId: input.userId,
      role: 'member',
      joinedAt: new Date().toISOString(),
    };
    snap.members.push(member);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('member:joined', { club, member });
    return { club, member };
  }

  public async addBook(input: {
    clubId: string;
    title: string;
    author: string;
    totalChapters: number;
    totalPages: number;
    coverUrl?: string;
    synopsis?: string;
    status?: 'current' | 'upcoming' | 'completed';
    externalLibraryBookId?: string;
    createdBy: string;
  }): Promise<ClubBook> {
    if (this.supabase) {
      if (input.status === 'current' || !input.status) {
        await this.supabase
          .from('club_books')
          .update({ status: 'completed' })
          .eq('club_id', input.clubId)
          .eq('status', 'current');
      }
      const { data, error } = await this.supabase
        .from('club_books')
        .insert({
          club_id: input.clubId,
          title: input.title,
          author: input.author,
          total_chapters: input.totalChapters,
          total_pages: input.totalPages,
          cover_url: input.coverUrl || null,
          synopsis: input.synopsis || '',
          status: input.status || 'current',
          external_library_book_id: input.externalLibraryBookId || null,
          created_by: input.createdBy,
        })
        .select()
        .single();
      if (error) throw error;
      return mapBookRow(data);
    }

    const snap = readLocalSnapshot();
    if (input.status === 'current' || !input.status) {
      snap.books.forEach((b) => {
        if (b.clubId === input.clubId && b.status === 'current') {
          b.status = 'completed';
        }
      });
    }
    const book: ClubBook = {
      id: generateId('book'),
      clubId: input.clubId,
      externalLibraryBookId: input.externalLibraryBookId || null,
      title: input.title.trim(),
      author: input.author.trim(),
      totalChapters: Math.max(1, Number(input.totalChapters) || 12),
      totalPages: Math.max(1, Number(input.totalPages) || 300),
      coverUrl: input.coverUrl || null,
      synopsis: input.synopsis?.trim() || '',
      status: input.status || 'current',
      createdBy: input.createdBy,
      createdAt: new Date().toISOString(),
    };
    snap.books.unshift(book);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('book:added', book);
    return book;
  }

  public async createChapterDiscussion(input: {
    clubId: string;
    bookId: string;
    chapterNumber: number;
    chapterTitle: string;
    title: string;
    openingPrompt: string;
    isSpoilerGuarded: boolean;
    createdBy: string;
  }): Promise<ChapterDiscussion> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('chapter_discussions')
        .insert({
          club_id: input.clubId,
          book_id: input.bookId,
          chapter_number: input.chapterNumber,
          chapter_title: input.chapterTitle,
          title: input.title,
          opening_prompt: input.openingPrompt,
          is_spoiler_guarded: input.isSpoilerGuarded,
          created_by: input.createdBy,
        })
        .select()
        .single();
      if (error) throw error;
      return mapDiscussionRow(data);
    }

    const snap = readLocalSnapshot();
    const now = new Date().toISOString();
    const discussion: ChapterDiscussion = {
      id: generateId('disc'),
      clubId: input.clubId,
      bookId: input.bookId,
      chapterNumber: Math.max(1, Number(input.chapterNumber) || 1),
      chapterTitle: input.chapterTitle.trim() || `Chapter ${Number(input.chapterNumber) || 1}`,
      title: input.title.trim(),
      openingPrompt: input.openingPrompt.trim(),
      isSpoilerGuarded: input.isSpoilerGuarded,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    };
    snap.discussions.push(discussion);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('discussion:created', discussion);
    return discussion;
  }

  public async sendMessage(input: {
    discussionId: string;
    clubId: string;
    userId: string;
    body: string;
    quoteExcerpt?: string;
    pageReference?: number;
    replyToId?: string;
  }): Promise<DiscussionMessage> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('discussion_messages')
        .insert({
          discussion_id: input.discussionId,
          club_id: input.clubId,
          user_id: input.userId,
          body: input.body,
          quote_excerpt: input.quoteExcerpt || null,
          page_reference: input.pageReference || null,
          reply_to_id: input.replyToId || null,
        })
        .select()
        .single();
      if (error) throw error;
      return mapMessageRow(data);
    }

    const snap = readLocalSnapshot();
    const now = new Date().toISOString();
    const message: DiscussionMessage = {
      id: generateId('msg'),
      discussionId: input.discussionId,
      clubId: input.clubId,
      userId: input.userId,
      body: input.body.trim(),
      quoteExcerpt: input.quoteExcerpt?.trim() || null,
      pageReference: input.pageReference ? Number(input.pageReference) : null,
      replyToId: input.replyToId || null,
      createdAt: now,
    };
    snap.messages.push(message);
    const disc = snap.discussions.find((d) => d.id === input.discussionId);
    if (disc) disc.updatedAt = now;
    writeLocalSnapshot(snap);
    this.emitLocalEvent('message:created', message);
    return message;
  }

  public async upsertReadingLog(input: {
    clubId: string;
    bookId: string;
    userId: string;
    currentChapter: number;
    currentPage: number;
    percentComplete: number;
    status: ReadingStatus;
    notes: string;
  }): Promise<ReadingLog> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('reading_logs')
        .upsert(
          {
            club_id: input.clubId,
            book_id: input.bookId,
            user_id: input.userId,
            current_chapter: input.currentChapter,
            current_page: input.currentPage,
            percent_complete: input.percentComplete,
            status: input.status,
            notes: input.notes,
          },
          { onConflict: 'club_id,book_id,user_id' }
        )
        .select()
        .single();
      if (error) throw error;
      return mapLogRow(data);
    }

    const snap = readLocalSnapshot();
    const now = new Date().toISOString();
    const existing = snap.readingLogs.find(
      (l) => l.clubId === input.clubId && l.bookId === input.bookId && l.userId === input.userId
    );
    if (existing) {
      existing.currentChapter = input.currentChapter;
      existing.currentPage = input.currentPage;
      existing.percentComplete = Math.min(100, Math.max(0, input.percentComplete));
      existing.status = input.status;
      existing.notes = input.notes;
      existing.updatedAt = now;
      writeLocalSnapshot(snap);
      this.emitLocalEvent('reading_log:updated', existing);
      return existing;
    }

    const log: ReadingLog = {
      id: generateId('log'),
      clubId: input.clubId,
      bookId: input.bookId,
      userId: input.userId,
      currentChapter: input.currentChapter,
      currentPage: input.currentPage,
      percentComplete: Math.min(100, Math.max(0, input.percentComplete)),
      status: input.status,
      notes: input.notes,
      updatedAt: now,
    };
    snap.readingLogs.push(log);
    writeLocalSnapshot(snap);
    this.emitLocalEvent('reading_log:updated', log);
    return log;
  }
}
