/**
 * App-facing data types. Rows come from `database.types.ts`; this file narrows the text and
 * json columns to what the schema's CHECK constraints and RPCs guarantee.
 */
import type { Json, Tables } from "@/lib/database.types";
import { parseRules, type DropRules, type Reward } from "@/drops/rules";
import { readSocials, type Socials } from "@/share/socials";

export type { Json } from "@/lib/database.types";
export type { DropRules, Reward, Decision, RewardKind } from "@/drops/rules";

export const PROFILE_KINDS = [
  "fan", "artist", "festival", "venue", "label", "brand", "film", "creator", "club", "studio",
  "streamer", "comedian", "actor",
] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];

export type DropStatus = "draft" | "live" | "finalists" | "closed" | "made_real";
export type DropPhase = "open" | "final";
export type ContentStatus = "published" | "hidden" | "pending";
export type LikeTarget = "entry" | "drop" | "comment";
export type CommentTarget = "entry" | "drop";

export const NOTIFICATION_KINDS = [
  "follow", "like", "comment", "remix", "vote_milestone", "drop_live", "drop_closing", "winner",
  "made_real", "credit", "mention",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const PROOF_KINDS = ["release", "booking", "filming", "install", "on_sale", "announcement"] as const;
export type ProofKind = (typeof PROOF_KINDS)[number];
export type MadeRealProof = { kind: ProofKind; text: string; url?: string; at: string };

/** Written by close_drop: how the winner was decided. */
export type DropResult = {
  mode: "crowd" | "artist_pick" | "live_final";
  decided_by: "final_votes" | "open_votes" | "artist" | "none";
  reason?: "final_below_min_votes" | "final_not_started" | "threshold_not_reached" | "no_entries";
  vote_threshold?: number;
  final_votes?: number;
  final_min_votes?: number;
  /** Final-phase votes per shortlisted entry; only present after close. */
  split?: Record<string, number>;
};

/** Generated avatar params or an official image URL (SPEC §5). */
export type AvatarParams = { seed?: string; url?: string; [key: string]: Json | undefined };
export type OfficialLink = { label: string; url: string };

export type Profile = Omit<Tables<"profiles">, "kind" | "avatar" | "official_links" | "socials"> & {
  kind: ProfileKind;
  avatar: AvatarParams;
  official_links: OfficialLink[];
  /** Links to their other platforms (handles only; nothing is connected). */
  socials: Socials;
};

/** The columns every card needs about a person. Use PROFILE_LITE in selects. */
export type ProfileLite = Pick<
  Profile,
  "id" | "handle" | "display_name" | "kind" | "avatar" | "accent_color" | "verified" | "demo_note"
>;
export const PROFILE_LITE = "id, handle, display_name, kind, avatar, accent_color, verified, demo_note";

export type Drop<Config = Record<string, unknown>> = Omit<
  Tables<"drops">,
  "status" | "phase" | "rules" | "config" | "cover" | "made_real" | "result"
> & {
  status: DropStatus;
  phase: DropPhase;
  rules: DropRules;
  config: Config;
  cover: Record<string, Json | undefined>;
  made_real: MadeRealProof | null;
  result: DropResult | null;
};
export type DropWithOwner<Config = Record<string, unknown>> = Drop<Config> & { owner: ProfileLite };

export type Entry<Payload = Record<string, unknown>> = Omit<Tables<"entries">, "status" | "payload"> & {
  status: ContentStatus;
  payload: Payload;
};
export type EntryWithAuthor<Payload = Record<string, unknown>> = Entry<Payload> & { author: ProfileLite };

export type Comment = Omit<Tables<"comments">, "status" | "target_kind"> & {
  status: ContentStatus;
  target_kind: CommentTarget;
};
export type CommentWithAuthor = Comment & { author: ProfileLite };

export type AppNotification = Omit<Tables<"notifications">, "kind" | "data"> & {
  kind: NotificationKind;
  data: Record<string, Json | undefined>;
};
export type NotificationWithContext = AppNotification & {
  actor: ProfileLite | null;
  drop: { id: string; title: string; type: string } | null;
};

export type Credit = Omit<Tables<"credits">, "role" | "rewards"> & {
  role: "winner" | "chain";
  rewards: Reward[];
};
export type CreditWithUser = Credit & { user: ProfileLite };

export type ShareKind = "entry_clip" | "winner_clip" | "helped_card" | "drop_link" | "entry_link";
export type ShareChannel = "web_share" | "link" | "png" | "download" | "whatsapp" | "x" | "facebook" | "telegram" | "story_image";
export type Share = Omit<Tables<"shares">, "kind" | "channel"> & { kind: ShareKind; channel: ShareChannel };

/** One coalesced snapshot per Drop: broadcast on `drop:<id>` and returned by get_drop_tally. */
export type DropTally = {
  drop_id: string;
  status: DropStatus;
  phase: DropPhase;
  votes_count: number;
  final_votes_count: number;
  /** Entry ids on the ballot (drops.final_shortlist), best first. */
  shortlist: string[];
  result: DropResult | null;
  entries_count: number;
  participants_count: number;
  /**
   * People who voted, either round (accounts + phones not kept on a profile); the final round only.
   * From the room read (get_room_state) only: absent on the plain read, and then never shown.
   */
  voters_count?: number;
  final_voters_count?: number;
  /** Open-phase votes per entry id. */
  entry_votes: Record<string, number>;
  winner_entry_id: string | null;
  version: number;
  updated_at: string;
};

export type StateEntry = {
  id: string;
  payload: Record<string, unknown>;
  caption: string | null;
  votes_count: number;
  generation: number;
  author_handle: string;
  author_name: string;
};

/** get_drop_state / GET /api/drops/[id]/state: what /live and /stage poll. */
export type DropState = Omit<DropTally, "entry_votes"> & {
  title: string;
  brief: string;
  type: string;
  decision: "crowd" | "artist_pick" | "live_final";
  closes_at: string | null;
  entries_lock_at: string | null;
  final_started_at: string | null;
  final_closes_at: string | null;
  final_min_votes: number;
  /** One sentence on how the winner was decided, e.g. "Decided by last night's votes". */
  result_note: string | null;
  /** True only when every number is from real people ("Live" badge); otherwise "Demo data". */
  is_live_real: boolean;
  made_real: MadeRealProof | null;
  owner: { handle: string; display_name: string; avatar: AvatarParams; verified: boolean } | null;
  shortlist_entries: StateEntry[];
  winner: StateEntry | null;
  /** Latest participant handles, newest first (the joined wall). */
  joined: string[];
  /** Made-real notifications actually shown on a device. */
  got_it: number;
  /** Added by the state route (src/lib/server/roomVotes.ts): the account-free room vote. The counts above already include it. */
  room?: {
    open_total: number; final_total: number;
    /** Devices that voted and were not kept on a profile (a kept one counts as a participant). */
    devices: number;
    /** Device votes per entry in the open round (public, like entries.votes_count). */
    open_by_entry?: Record<string, number>;
    /** Device votes per finalist, only once the Drop is closed. */
    final_by_entry?: Record<string, number> | null;
  };
  /** Room votes per finalist, only once the Drop is closed. */
  room_final_split?: Record<string, number> | null;
  /** The open ballot (top 12, account + room votes), so /live needs no per-phone entries read. */
  entries?: StateEntry[];
  track?: { title: string; artist: string } | null;
  demo_concept?: boolean;
  votes_per_user?: number;
};

export type VoteResult = {
  drop_id: string;
  entry_id: string;
  phase: DropPhase;
  voted: boolean;
  /** Open-phase votes of the entry; null for a final vote (the split is hidden). */
  entry_votes: number | null;
  votes_left: number;
  votes_per_user: number;
  tally: DropTally;
};
export type LikeResult = { target_kind: LikeTarget; target_id: string; liked: boolean; likes_count: number };
export type FollowResult = { followee_id: string; following: boolean; followers_count: number };

// --- row -> app type -------------------------------------------------------------------------------

function asObject(value: unknown): Record<string, Json | undefined> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, Json | undefined>)
    : {};
}

export function toProfile(row: Tables<"profiles">): Profile {
  return {
    ...row,
    kind: (PROFILE_KINDS as readonly string[]).includes(row.kind) ? (row.kind as ProfileKind) : "fan",
    avatar: asObject(row.avatar) as AvatarParams,
    official_links: Array.isArray(row.official_links) ? (row.official_links as OfficialLink[]) : [],
    socials: readSocials(row.socials),
  };
}

export function toDrop<Config = Record<string, unknown>>(row: Tables<"drops">): Drop<Config> {
  return {
    ...row,
    status: row.status as DropStatus,
    phase: row.phase as DropPhase,
    rules: parseRules(row.rules),
    config: asObject(row.config) as Config,
    cover: asObject(row.cover),
    made_real: (row.made_real as MadeRealProof | null) ?? null,
    result: (row.result as DropResult | null) ?? null,
  };
}

export function toEntry<Payload = Record<string, unknown>>(row: Tables<"entries">): Entry<Payload> {
  return { ...row, status: row.status as ContentStatus, payload: asObject(row.payload) as Payload };
}
