"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { assertChecked, precheck } from "@/ai/precheck";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import {
  PROFILE_LITE, toProfile, type AppNotification, type CommentTarget, type CommentWithAuthor, type FollowResult,
  type LikeResult, type LikeTarget, type NotificationKind, type NotificationWithContext, type Profile, type ProfileLite,
} from "@/lib/types";
import { withRoom } from "@/lib/api/roomTotals";

// --- likes -------------------------------------------------------------------------------------------

/** Ids the signed-in user has liked, per target kind (their own rows only, by RLS). */
export function useMyLikes(kind: LikeTarget) {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.myLikes(kind, userId),
    enabled: userId !== null,
    staleTime: 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await getSupabase().from("likes").select("target_id")
        .eq("user_id", userId as string).eq("target_kind", kind).order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []).map((row) => row.target_id);
    },
  });
}

/**
 * Toggle a like. Optimistic on the "my likes" set; the returned likes_count is the truth for
 * the counter (components keep it in local state: see LikeButton).
 */
export function useToggleLike(kind: LikeTarget) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (targetId: string): Promise<LikeResult & { userId: string }> => {
      const account = await ensureAccount();
      const { data, error } = await getSupabase().rpc("toggle_like", { p_target_kind: kind, p_target_id: targetId });
      if (error) throw error;
      return { ...(data as unknown as LikeResult), userId: account.userId };
    },
    onSuccess: (result) => {
      queryClient.setQueryData<string[]>(qk.myLikes(kind, result.userId), (current) => {
        const rest = (current ?? []).filter((id) => id !== result.target_id);
        return result.liked ? [result.target_id, ...rest] : rest;
      });
    },
  });
}

// --- follows ------------------------------------------------------------------------------------------

export function useIsFollowing(followeeId: string | null | undefined) {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.following(userId, followeeId ?? ""),
    enabled: userId !== null && !!followeeId && followeeId !== userId,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase().from("follows").select("followee_id")
        .eq("follower_id", userId as string).eq("followee_id", followeeId as string).maybeSingle();
      if (error) throw error;
      return data !== null;
    },
  });
}

export function useToggleFollow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (followeeId: string): Promise<FollowResult & { userId: string }> => {
      const account = await ensureAccount();
      const { data, error } = await getSupabase().rpc("toggle_follow", { p_followee_id: followeeId });
      if (error) throw error;
      return { ...(data as unknown as FollowResult), userId: account.userId };
    },
    onSuccess: (result) => {
      queryClient.setQueryData(qk.following(result.userId, result.followee_id), result.following);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: qk.me(result.userId) });
    },
  });
}

// --- profiles -----------------------------------------------------------------------------------------

export function useProfile(handle: string) {
  return useQuery({
    queryKey: qk.profile(handle),
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await getSupabase().from("profiles").select("*").eq("handle", handle.toLowerCase()).maybeSingle();
      if (error) throw error;
      return data ? toProfile(data) : null;
    },
  });
}

/** Search accounts and Drops by prefix / substring. Test accounts stay hidden. */
export function useSearch(term: string) {
  const q = term.trim().replace(/[%_,()]/g, "").slice(0, 40);
  return useQuery({
    queryKey: qk.search(q),
    enabled: q.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const supabase = getSupabase();
      const [profiles, drops] = await Promise.all([
        supabase.from("profiles").select(`${PROFILE_LITE}, followers_count`).eq("is_test", false)
          .or(`handle.ilike.${q}%,display_name.ilike.%${q}%`).order("followers_count", { ascending: false }).limit(8),
        supabase.from("drops").select("id, title, type, status, participants_count").neq("status", "draft")
          .ilike("title", `%${q}%`).order("participants_count", { ascending: false }).limit(8),
      ]);
      if (profiles.error) throw profiles.error;
      if (drops.error) throw drops.error;
      return {
        profiles: (profiles.data ?? []) as unknown as (ProfileLite & { followers_count: number })[],
        drops: await withRoom(drops.data ?? []),
      };
    },
  });
}

// --- comments -----------------------------------------------------------------------------------------

export function useComments(kind: CommentTarget, targetId: string) {
  return useQuery({
    queryKey: qk.comments(kind, targetId),
    queryFn: async (): Promise<CommentWithAuthor[]> => {
      const { data, error } = await getSupabase().from("comments")
        .select(`*, author:profiles!comments_author_id_fkey(${PROFILE_LITE})`)
        .eq("target_kind", kind).eq("target_id", targetId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        ...row,
        status: row.status as CommentWithAuthor["status"],
        target_kind: row.target_kind as CommentTarget,
        author: row.author as unknown as ProfileLite,
      }));
    },
  });
}

export function useAddComment(kind: CommentTarget, targetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: string): Promise<{ held: boolean }> => {
      await ensureAccount();
      // AI moderation before publish: a hold makes add_comment store the comment as pending.
      assertChecked(await precheck("comment", [body]));
      const { data, error } = await getSupabase().rpc("add_comment", { p_target_kind: kind, p_target_id: targetId, p_body: body });
      if (error) throw error;
      return { held: data.status !== "published" };
    },
    onSuccess: ({ held }) => {
      void queryClient.invalidateQueries({ queryKey: qk.comments(kind, targetId) });
      if (!held) bumpFeedComments(queryClient, targetId);
    },
  });
}

/**
 * A published comment counts on the feed rail at once: the feed (cached 30 s, every tab) carries
 * comments_count on its raw rows, so the matching Drop or entry row is bumped in place. Pages
 * without that id keep their identity.
 */
function bumpFeedComments(queryClient: QueryClient, targetId: string) {
  type Row = Record<string, unknown>;
  const bump = (value: unknown): unknown => {
    const row = value as { id?: unknown; comments_count?: unknown } | null;
    return row && typeof row === "object" && row.id === targetId && typeof row.comments_count === "number"
      ? { ...row, comments_count: row.comments_count + 1 } : value;
  };
  queryClient.setQueriesData<{ pages: Row[]; pageParams: unknown[] }>({ queryKey: ["feed"] }, (data) => !data || !Array.isArray(data.pages) ? data : {
    ...data,
    pages: data.pages.map((page) => (!JSON.stringify(page).includes(targetId) ? page : Object.fromEntries(Object.entries(page).map(([key, list]) => [
      key,
      Array.isArray(list) ? list.map((item: Row) => Object.fromEntries(Object.entries(item).map(([field, value]) => [field, bump(value)]))) : list,
    ])))),
  });
}

// --- notifications ------------------------------------------------------------------------------------

export function useNotifications() {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.notifications(userId),
    enabled: userId !== null,
    queryFn: async (): Promise<NotificationWithContext[]> => {
      const { data, error } = await getSupabase().from("notifications")
        .select(`*, actor:profiles!notifications_actor_id_fkey(${PROFILE_LITE}), drop:drops!notifications_drop_id_fkey(id, title, type)`)
        .eq("user_id", userId as string).order("created_at", { ascending: false }).limit(80);
      if (error) throw error;
      // About a Drop you can no longer see (hidden, drops.hidden_at): not listed, so no dead link.
      return (data ?? []).filter((row) => !row.drop_id || row.drop).map((row) => ({
        ...(row as unknown as AppNotification),
        kind: row.kind as NotificationKind,
        data: (row.data ?? {}) as AppNotification["data"],
        actor: (row.actor as unknown as ProfileLite | null) ?? null,
        drop: (row.drop as unknown as NotificationWithContext["drop"]) ?? null,
      }));
    },
  });
}

/** Unread count for the nav badge. Polls as the fallback of the private realtime channel. */
export function useUnreadCount() {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.unreadCount(userId),
    enabled: userId !== null,
    refetchInterval: 20_000,
    queryFn: async (): Promise<number> => {
      const { count, error } = await getSupabase().from("notifications")
        .select("id", { count: "exact", head: true }).eq("user_id", userId as string).is("read_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useMarkNotifications() {
  const queryClient = useQueryClient();
  const { userId } = useSession();
  return useMutation({
    mutationFn: async (input: { ids: string[] | null; as: "read" | "seen" }): Promise<void> => {
      const supabase = getSupabase();
      const { error } = input.as === "read"
        ? await supabase.rpc("mark_notifications_read", { p_ids: input.ids })
        : await supabase.rpc("mark_notifications_seen", { p_ids: input.ids });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.notifications(userId) });
    },
  });
}
