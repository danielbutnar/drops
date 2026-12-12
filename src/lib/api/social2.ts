"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assertChecked, precheck } from "@/ai/precheck";
import { assertQualityBar } from "@/lib/api/drops";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import type { CommentTarget } from "@/lib/types";

/**
 * Slice 8 (UX audit #8): delete or edit your own entry, delete your own comment, report an entry,
 * comment or profile, block an account. RPCs from 2026121214358_social_fixes.sql, typed here
 * until database.types.ts is regenerated.
 */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = getSupabase() as unknown as {
    rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export type ReportTarget = "entry" | "comment" | "profile" | "drop";

export const REPORT_REASONS = [
  "Spam or a scam",
  "Hate, insults or harassment",
  "Sexual or violent content",
  "Copies someone else's work",
  "Pretends to be someone, or names a real person",
  "Something else",
] as const;

export function useReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: ReportTarget; id: string; reason: string }): Promise<void> => {
      await ensureAccount();
      await rpc("report_content", { p_target_kind: input.kind, p_target_id: input.id, p_reason: input.reason });
    },
    // Enough reports hide an entry (report_autohide migration): refetch so it goes away here too.
    onSuccess: (_data, input) => {
      if (input.kind === "entry") void queryClient.invalidateQueries({ queryKey: qk.entry(input.id) });
    },
  });
}

/** Accounts the signed-in user blocked (their own rows only, by RLS). */
export function useMyBlocks() {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.blocks(userId),
    enabled: userId !== null,
    staleTime: 60_000,
    queryFn: async (): Promise<string[]> => {
      const client = getSupabase() as unknown as {
        from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: { blocked_id: string }[] | null; error: unknown }> } };
      };
      const { data, error } = await client.from("blocks").select("blocked_id").eq("blocker_id", userId as string);
      if (error) throw error;
      return (data ?? []).map((row) => row.blocked_id);
    },
  });
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { userId: string; block: boolean }): Promise<{ blocked: boolean }> => {
      await ensureAccount();
      return rpc<{ blocked: boolean }>("block_user", { p_user_id: input.userId, p_block: input.block });
    },
    // What you can see changes everywhere (feed, entries, comments, follows).
    onSuccess: () => void queryClient.invalidateQueries(),
  });
}

export function useDeleteEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { entryId: string; dropId: string }): Promise<void> => {
      await ensureAccount();
      await rpc("delete_entry", { p_entry_id: input.entryId });
    },
    onSuccess: (_data, input) => {
      queryClient.removeQueries({ queryKey: qk.entry(input.entryId) });
      void queryClient.invalidateQueries({ queryKey: qk.drop(input.dropId) });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

/** held: the safety check stopped it; review: saved, and back in the owner's review (Curated). */
export type EditResult = { held: boolean; review: boolean };

/** Edit the words of your entry. The AI precheck runs first: a hold saves nothing. */
export function useEditEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { entryId: string; dropId: string; parentId: string | null; payload: Record<string, unknown>; caption: string | null; texts: string[] }): Promise<EditResult> => {
      await ensureAccount();
      await assertQualityBar(queryClient, input.dropId, input.payload, input.parentId, true);
      const check = await precheck("entry", input.texts.filter((t) => t.trim() !== ""), { payload: input.payload, caption: input.caption });
      assertChecked(check);
      if (check.verdict === "hold") return { held: true, review: false };
      const row = await rpc<{ status: string; moderation?: { held_by?: string } | null } | null>("edit_entry", { p_entry_id: input.entryId, p_payload: input.payload, p_caption: input.caption });
      if (!row) throw new AppError("unknown");
      const review = row.status === "pending" && row.moderation?.held_by === "owner_review";
      return { held: row.status !== "published" && !review, review };
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: qk.entry(input.entryId) });
      void queryClient.invalidateQueries({ queryKey: qk.drop(input.dropId) });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}

export function useDeleteComment(kind: CommentTarget, targetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: string): Promise<void> => {
      await ensureAccount();
      await rpc("delete_comment", { p_comment_id: commentId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.comments(kind, targetId) });
      void queryClient.invalidateQueries({ queryKey: kind === "entry" ? qk.entry(targetId) : qk.drop(targetId) });
    },
  });
}

/** The Drop's owner hides an entry in their Drop (hide_entry). */
export function useHideEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { entryId: string; dropId: string }): Promise<void> => {
      await ensureAccount();
      await rpc("hide_entry", { p_entry_id: input.entryId, p_hidden: true });
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: qk.entry(input.entryId) });
      void queryClient.invalidateQueries({ queryKey: qk.drop(input.dropId) });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}
