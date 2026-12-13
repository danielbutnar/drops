/**
 * Database types for schema v1 (supabase/migrations/2026121210*.sql).
 *
 * Hand-written in the shape `supabase gen types` produces, because the staging project was not
 * reachable when the foundation was built. `pnpm db:types` (coordinator only) overwrites this
 * file with the generated version; nothing else should import generated internals. App code
 * imports the friendly aliases from `@/lib/types`.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel<Name extends string, Col extends string, Ref extends string, One extends boolean = false> = {
  foreignKeyName: Name;
  columns: [Col];
  isOneToOne: One;
  referencedRelation: Ref;
  referencedColumns: ["id"];
};

type ProfileRow = {
  id: string;
  handle: string;
  display_name: string;
  kind: string;
  bio: string;
  avatar: Json;
  accent_color: string | null;
  city: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  demo_note: string | null;
  official_links: Json;
  socials: Json;
  consent_insights: boolean;
  is_test: boolean;
  is_guest: boolean;
  joined_via: string | null;
  interests: string[];
  onboarded_at: string | null;
  followers_count: number;
  following_count: number;
  created_at: string;
};

type DropRow = {
  id: string;
  owner_id: string;
  type: string;
  title: string;
  brief: string;
  cover: Json;
  config: Json;
  rules: Json;
  status: string;
  opens_at: string;
  closes_at: string | null;
  closed_at: string | null;
  phase: string;
  entries_lock_at: string | null;
  final_started_at: string | null;
  final_closes_at: string | null;
  final_min_votes: number;
  final_shortlist: string[];
  result: Json | null;
  result_note: string | null;
  is_live_real: boolean;
  winner_entry_id: string | null;
  made_real: Json | null;
  entries_count: number;
  remixes_count: number;
  votes_count: number;
  final_votes_count: number;
  participants_count: number;
  likes_count: number;
  comments_count: number;
  created_at: string;
};

type EntryRow = {
  id: string;
  drop_id: string;
  author_id: string;
  parent_id: string | null;
  root_id: string | null;
  generation: number;
  payload: Json;
  caption: string | null;
  ai_assisted: boolean;
  status: string;
  moderation: Json | null;
  likes_count: number;
  votes_count: number;
  comments_count: number;
  remixes_count: number;
  created_at: string;
};

type VoteRow = {
  id: string;
  drop_id: string;
  entry_id: string;
  voter_id: string;
  phase: string;
  ref_entry_id: string | null;
  city: string | null;
  country_code: string | null;
  created_at: string;
};

type LikeRow = { user_id: string; target_kind: string; target_id: string; created_at: string };

type CommentRow = {
  id: string;
  target_kind: string;
  target_id: string;
  author_id: string;
  body: string;
  status: string;
  sentiment: string | null;
  likes_count: number;
  created_at: string;
};

type NotificationRow = {
  id: string;
  user_id: string;
  kind: string;
  actor_id: string | null;
  drop_id: string | null;
  entry_id: string | null;
  data: Json;
  read_at: string | null;
  seen_at: string | null;
  created_at: string;
};

type CreditRow = {
  id: string;
  drop_id: string;
  entry_id: string;
  user_id: string;
  role: string;
  share_pct: number;
  rewards: Json;
  created_at: string;
};

type ReportRow = {
  id: string;
  reporter_id: string;
  target_kind: string;
  target_id: string;
  reason: string;
  created_at: string;
};

type AiCallRow = {
  id: string;
  user_id: string | null;
  feature: string;
  tokens_in: number;
  tokens_out: number;
  created_at: string;
};

type DropParticipantRow = {
  drop_id: string;
  user_id: string;
  entered: boolean;
  remixed: boolean;
  voted: boolean;
  created_at: string;
};

type DropTallyRow = {
  drop_id: string;
  status: string;
  phase: string;
  votes_count: number;
  final_votes_count: number;
  shortlist: string[];
  result: Json | null;
  entries_count: number;
  participants_count: number;
  entry_votes: Json;
  winner_entry_id: string | null;
  version: number;
  last_broadcast_at: string | null;
  updated_at: string;
};

type ShareRow = {
  id: string;
  user_id: string | null;
  drop_id: string | null;
  entry_id: string | null;
  kind: string;
  channel: string;
  ref_code: string;
  created_at: string;
};

type DropReminderRow = { user_id: string; drop_id: string; created_at: string; notified_at: string | null };

type FollowRow = { follower_id: string; followee_id: string; created_at: string };

type BlockedTermRow = { term: string; created_at: string };

/** Released song titles only (20261212232012_artist_catalogue.sql). */
type ArtistCatalogueRow = {
  artist_id: string;
  titles: Json;
  source_url: string;
  source_name: string;
  checked_on: string;
  updated_at: string;
};

type TableOf<Row extends Record<string, unknown>, Required extends keyof Row, Rels extends unknown[]> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Rels;
};

export type Database = {
  public: {
    Tables: {
      profiles: TableOf<ProfileRow, "id" | "handle" | "display_name", []>;
      follows: TableOf<
        FollowRow,
        "follower_id" | "followee_id",
        [
          Rel<"follows_follower_id_fkey", "follower_id", "profiles">,
          Rel<"follows_followee_id_fkey", "followee_id", "profiles">,
        ]
      >;
      drops: TableOf<
        DropRow,
        "owner_id" | "type" | "title" | "brief",
        [
          Rel<"drops_owner_id_fkey", "owner_id", "profiles">,
          Rel<"drops_winner_entry_id_fkey", "winner_entry_id", "entries">,
        ]
      >;
      entries: TableOf<
        EntryRow,
        "drop_id" | "author_id",
        [
          Rel<"entries_drop_id_fkey", "drop_id", "drops">,
          Rel<"entries_author_id_fkey", "author_id", "profiles">,
          Rel<"entries_parent_id_fkey", "parent_id", "entries">,
          Rel<"entries_root_id_fkey", "root_id", "entries">,
        ]
      >;
      votes: TableOf<
        VoteRow,
        "drop_id" | "entry_id" | "voter_id",
        [
          Rel<"votes_drop_id_fkey", "drop_id", "drops">,
          Rel<"votes_entry_id_fkey", "entry_id", "entries">,
          Rel<"votes_voter_id_fkey", "voter_id", "profiles">,
        ]
      >;
      likes: TableOf<
        LikeRow,
        "user_id" | "target_kind" | "target_id",
        [Rel<"likes_user_id_fkey", "user_id", "profiles">]
      >;
      comments: TableOf<
        CommentRow,
        "target_kind" | "target_id" | "author_id" | "body",
        [Rel<"comments_author_id_fkey", "author_id", "profiles">]
      >;
      notifications: TableOf<
        NotificationRow,
        "user_id" | "kind",
        [
          Rel<"notifications_user_id_fkey", "user_id", "profiles">,
          Rel<"notifications_actor_id_fkey", "actor_id", "profiles">,
          Rel<"notifications_drop_id_fkey", "drop_id", "drops">,
          Rel<"notifications_entry_id_fkey", "entry_id", "entries">,
        ]
      >;
      credits: TableOf<
        CreditRow,
        "drop_id" | "entry_id" | "user_id" | "role" | "share_pct",
        [
          Rel<"credits_drop_id_fkey", "drop_id", "drops">,
          Rel<"credits_entry_id_fkey", "entry_id", "entries">,
          Rel<"credits_user_id_fkey", "user_id", "profiles">,
        ]
      >;
      reports: TableOf<
        ReportRow,
        "reporter_id" | "target_kind" | "target_id" | "reason",
        [Rel<"reports_reporter_id_fkey", "reporter_id", "profiles">]
      >;
      ai_calls: TableOf<AiCallRow, "feature", [Rel<"ai_calls_user_id_fkey", "user_id", "profiles">]>;
      drop_participants: TableOf<
        DropParticipantRow,
        "drop_id" | "user_id",
        [
          Rel<"drop_participants_drop_id_fkey", "drop_id", "drops">,
          Rel<"drop_participants_user_id_fkey", "user_id", "profiles">,
        ]
      >;
      drop_tallies: TableOf<
        DropTallyRow,
        "drop_id",
        [Rel<"drop_tallies_drop_id_fkey", "drop_id", "drops", true>]
      >;
      shares: TableOf<
        ShareRow,
        "kind",
        [
          Rel<"shares_user_id_fkey", "user_id", "profiles">,
          Rel<"shares_drop_id_fkey", "drop_id", "drops">,
          Rel<"shares_entry_id_fkey", "entry_id", "entries">,
        ]
      >;
      drop_reminders: TableOf<
        DropReminderRow,
        "user_id" | "drop_id",
        [Rel<"drop_reminders_user_id_fkey", "user_id", "profiles">, Rel<"drop_reminders_drop_id_fkey", "drop_id", "drops">]
      >;
      blocked_terms: TableOf<BlockedTermRow, "term", []>;
      artist_catalogue: TableOf<
        ArtistCatalogueRow,
        "artist_id" | "source_url" | "checked_on",
        [Rel<"artist_catalogue_artist_id_fkey", "artist_id", "profiles", true>]
      >;
    };
    Views: { [_ in never]: never };
    Functions: {
      open_drop: {
        Args: {
          p_type: string;
          p_title: string;
          p_brief: string;
          p_config?: Json;
          p_rules?: Json;
          p_cover?: Json;
          p_closes_at?: string | null;
          p_publish?: boolean;
        };
        Returns: DropRow;
      };
      publish_drop: { Args: { p_drop_id: string }; Returns: DropRow };
      create_entry: {
        Args: {
          p_drop_id: string;
          p_payload: Json;
          p_caption?: string | null;
          p_parent_id?: string | null;
          p_terms_accepted?: boolean;
          p_ai_assisted?: boolean;
        };
        Returns: EntryRow;
      };
      cast_vote: {
        Args: { p_entry_id: string; p_phase?: string; p_ref_entry_id?: string | null };
        Returns: Json;
      };
      unvote: { Args: { p_entry_id: string }; Returns: Json };
      toggle_like: { Args: { p_target_kind: string; p_target_id: string }; Returns: Json };
      toggle_follow: { Args: { p_followee_id: string }; Returns: Json };
      add_comment: {
        Args: { p_target_kind: string; p_target_id: string; p_body: string };
        Returns: CommentRow;
      };
      hide_entry: { Args: { p_entry_id: string; p_hidden?: boolean }; Returns: EntryRow };
      set_drop_quality_bar: { Args: { p_drop_id: string; p_bar: string }; Returns: DropRow };
      start_final: { Args: { p_drop_id: string; p_duration_seconds?: number | null }; Returns: DropRow };
      lock_entries: { Args: { p_drop_id: string; p_at?: string | null }; Returns: DropRow };
      close_drop: { Args: { p_drop_id: string; p_winner_entry_id?: string | null }; Returns: DropRow };
      mark_made_real: { Args: { p_drop_id: string; p_proof: Json }; Returns: DropRow };
      mark_notifications_read: { Args: { p_ids?: string[] | null }; Returns: number };
      mark_notifications_seen: { Args: { p_ids?: string[] | null }; Returns: number };
      complete_onboarding: {
        Args: {
          p_interests?: string[];
          p_city?: string | null;
          p_country_code?: string | null;
          p_lat?: number | null;
          p_lng?: number | null;
          p_consent_insights?: boolean;
        };
        Returns: Json;
      };
      get_drop_tally: { Args: { p_drop_id: string }; Returns: Json };
      get_drop_state: { Args: { p_drop_id: string }; Returns: Json };
      recount_counters: { Args: { p_drop_id?: string | null }; Returns: number };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
