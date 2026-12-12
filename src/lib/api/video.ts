"use client";

/** Short videos (src/drops/video): the author's own check status and the owner's cover switch. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DropCoverValue } from "@/drops/video/model";
import { ensureAccount } from "@/lib/auth/actions";
import type { Json } from "@/lib/database.types";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import { toDrop, type Drop } from "@/lib/types";

export type VideoCheckRow = { status: "unchecked" | "ok" | "hold"; category: string | null; checked_at: string | null };

type Untyped = {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => { maybeSingle: () => PromiseLike<{ data: VideoCheckRow | null; error: { message: string } | null }> } } };
  };
};

/** The moderation status of one of my videos (RLS: only the uploader reads the row). */
export function useVideoCheck(bucket: string, path: string, enabled = true) {
  return useQuery({
    queryKey: qk.videoCheck(bucket, path),
    enabled,
    queryFn: async (): Promise<VideoCheckRow | null> => {
      const client = getSupabase() as unknown as Untyped;
      const { data, error } = await client.from("video_checks").select("status, category, checked_at").eq("bucket", bucket).eq("path", path).maybeSingle();
      if (error) throw error;
      return data;
    },
    // While unchecked, look again now and then: a later check may clear it.
    refetchInterval: (query) => (query.state.data?.status === "unchecked" ? 15_000 : false),
  });
}

/** The owner posts their Drop as a short video, or back as an art card. */
export function useSetDropCover(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (cover: DropCoverValue): Promise<Drop> => {
      await ensureAccount();
      const rpc = getSupabase().rpc.bind(getSupabase()) as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
      const { data, error } = await rpc("set_drop_cover", { p_drop_id: dropId, p_cover: cover as unknown as Json });
      if (error) throw error;
      return toDrop(data as Parameters<typeof toDrop>[0]);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.drop(dropId) });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}
