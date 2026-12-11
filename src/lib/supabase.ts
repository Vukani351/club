import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          uuid: string | null;
          phone: string | null;
          avatar_url: string | null;
          display_name: string;
          created_at: string;
          updated_at: string;
          user_role: 'user' | 'admin';
        };
        Insert: {
          id: string;
          uuid?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          display_name: string;
          created_at?: string;
          updated_at?: string;
          user_role?: 'user' | 'admin';
        };
        Update: {
          uuid?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          display_name?: string;
          updated_at?: string;
          user_role?: 'user' | 'admin';
        };
        Relationships: [];
      };
      book_clubs: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string;
          invite_code: string;
          visibility: 'public' | 'private';
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string;
          invite_code?: string;
          visibility?: 'public' | 'private';
          created_by: string;
        };
        Update: {
          name?: string;
          description?: string;
          visibility?: 'public' | 'private';
        };
        Relationships: [];
      };
      club_members: {
        Row: {
          id: string;
          club_id: string;
          user_id: string;
          role: 'host' | 'moderator' | 'member';
          joined_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          user_id: string;
          role?: 'host' | 'moderator' | 'member';
        };
        Update: {
          role?: 'host' | 'moderator' | 'member';
        };
        Relationships: [];
      };
      club_books: {
        Row: {
          id: string;
          club_id: string;
          external_library_book_id: string | null;
          title: string;
          author: string;
          total_chapters: number;
          total_pages: number;
          cover_url: string | null;
          synopsis: string;
          status: 'current' | 'upcoming' | 'completed';
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          external_library_book_id?: string | null;
          title: string;
          author: string;
          total_chapters: number;
          total_pages: number;
          cover_url?: string | null;
          synopsis?: string;
          status?: 'current' | 'upcoming' | 'completed';
          created_by: string;
        };
        Update: {
          status?: 'current' | 'upcoming' | 'completed';
          title?: string;
          author?: string;
        };
        Relationships: [];
      };
      chapter_discussions: {
        Row: {
          id: string;
          club_id: string;
          book_id: string;
          chapter_number: number;
          chapter_title: string;
          title: string;
          opening_prompt: string;
          is_spoiler_guarded: boolean;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          book_id: string;
          chapter_number: number;
          chapter_title?: string;
          title: string;
          opening_prompt?: string;
          is_spoiler_guarded?: boolean;
          created_by: string;
        };
        Update: {
          title?: string;
          opening_prompt?: string;
          is_spoiler_guarded?: boolean;
        };
        Relationships: [];
      };
      discussion_messages: {
        Row: {
          id: string;
          discussion_id: string;
          club_id: string;
          user_id: string;
          body: string;
          quote_excerpt: string | null;
          page_reference: number | null;
          reply_to_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          discussion_id: string;
          club_id: string;
          user_id: string;
          body: string;
          quote_excerpt?: string | null;
          page_reference?: number | null;
          reply_to_id?: string | null;
        };
        Update: {
          body?: string;
        };
        Relationships: [];
      };
      reading_logs: {
        Row: {
          id: string;
          club_id: string;
          book_id: string;
          user_id: string;
          current_chapter: number;
          current_page: number;
          percent_complete: number;
          status: 'not_started' | 'reading' | 'caught_up' | 'finished';
          notes: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          book_id: string;
          user_id: string;
          current_chapter: number;
          current_page: number;
          percent_complete: number;
          status: 'not_started' | 'reading' | 'caught_up' | 'finished';
          notes?: string;
        };
        Update: {
          current_chapter?: number;
          current_page?: number;
          percent_complete?: number;
          status?: 'not_started' | 'reading' | 'caught_up' | 'finished';
          notes?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project-ref') &&
      !supabaseAnonKey.includes('your-supabase-anon-key') &&
      supabaseUrl.startsWith('https://')
  );
}

let cachedClient: SupabaseClient<Database> | null = null;
const customTokenClients = new WeakMap<
  SupabaseClient<Database>,
  {
    getAccessToken: () => Promise<string | null>;
    identityClient: SupabaseClient<Database>;
  }
>();

export function createBookClubSupabaseClient(
  url?: string,
  anonKey?: string,
  getAccessToken?: () => Promise<string | null>
): SupabaseClient<Database> | null {
  const resolvedUrl = url || supabaseUrl;
  const resolvedKey = anonKey || supabaseAnonKey;
  if (!resolvedUrl || !resolvedKey || !resolvedUrl.startsWith('http')) {
    return null;
  }

  const realtime = {
    params: {
      eventsPerSecond: 10,
    },
  };

  if (getAccessToken) {
    const client = createClient<Database>(resolvedUrl, resolvedKey, {
      accessToken: getAccessToken,
      realtime,
    });
    // Supabase disables auth methods on accessToken clients; use the same token to verify identity.
    const identityClient = createClient<Database>(resolvedUrl, resolvedKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    customTokenClients.set(client, { getAccessToken, identityClient });
    return client;
  }

  return createClient<Database>(resolvedUrl, resolvedKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'book-club-mfe-auth',
    },
    realtime,
  });
}

export async function getAuthenticatedSupabaseUser(client: SupabaseClient<Database>) {
  const customTokenClient = customTokenClients.get(client);
  if (customTokenClient) {
    const token = await customTokenClient.getAccessToken();
    if (!token) throw new Error('Not signed in');
    const { data, error } = await customTokenClient.identityClient.auth.getUser(token);
    if (error) throw error;
    if (!data.user) throw new Error('Not signed in');
    return data.user;
  }

  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Not signed in');
  return data.user;
}

export function getSupabaseClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createBookClubSupabaseClient();
  }
  return cachedClient;
}
