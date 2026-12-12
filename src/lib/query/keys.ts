/**
 * Every TanStack Query key in the app. Use these, never inline arrays, so that mutations and
 * realtime updates can find what to patch. Hierarchical: invalidating qk.drop(id) also
 * refreshes its entries, tally and votes.
 */
export const qk = {
  me: (userId: string | null) => ["me", userId] as const,
  profile: (handle: string) => ["profile", handle] as const,
  profileTab: (handle: string, tab: string) => ["profile", handle, tab] as const,
  following: (userId: string | null, followeeId: string) => ["following", userId, followeeId] as const,

  drops: (filter: string) => ["drops", filter] as const,
  drop: (dropId: string) => ["drop", dropId] as const,
  dropEntries: (dropId: string, sort: string) => ["drop", dropId, "entries", sort] as const,
  dropTally: (dropId: string) => ["drop", dropId, "tally"] as const,
  dropState: (dropId: string) => ["drop", dropId, "state"] as const,
  dropCredits: (dropId: string) => ["drop", dropId, "credits"] as const,
  myVotes: (dropId: string, userId: string | null) => ["drop", dropId, "my-votes", userId] as const,

  entry: (entryId: string) => ["entry", entryId] as const,
  entryChain: (entryId: string) => ["entry", entryId, "chain"] as const,
  entryRemixes: (entryId: string) => ["entry", entryId, "remixes"] as const,

  comments: (kind: string, targetId: string) => ["comments", kind, targetId] as const,
  myLikes: (kind: string, userId: string | null) => ["likes", kind, userId] as const,

  feed: (tab: string, userId: string | null) => ["feed", tab, userId] as const,
  search: (query: string) => ["search", query] as const,

  notifications: (userId: string | null) => ["notifications", userId] as const,
  unreadCount: (userId: string | null) => ["notifications", userId, "unread"] as const,

  insights: (scope: string) => ["insights", scope] as const,

  blocks: (userId: string | null) => ["blocks", userId] as const,

  videoCheck: (bucket: string, path: string) => ["video-check", bucket, path] as const,
};
