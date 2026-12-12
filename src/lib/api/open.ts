"use client";

/** Open a Drop (slice 12): the wizard's publish, through the moderation check, then open_drop. */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { precheck } from "@/ai/precheck";
import type { DropRules } from "@/drops/rules";
import { ensureAccount } from "@/lib/auth/actions";
import type { Json } from "@/lib/database.types";
import { AppError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";
import { toDrop, type Drop } from "@/lib/types";

export type OpenInput = {
  type: string;
  title: string;
  brief: string;
  config: Record<string, unknown>;
  rules: Partial<DropRules>;
  /** drops.cover: { kind: "post" } or the short video from the cover picker. */
  cover: Record<string, unknown>;
  /** ISO; open_drop refuses a time in the past. */
  closesAt: string;
  ownerTerms: boolean;
  /** Save without publishing (used after a moderation hold). */
  asDraft?: boolean;
};
export type OpenResult = { held: true; category: string | null } | { held: false; drop: Drop };

/** The words of a Drop that the moderation check reads. */
function dropTexts(input: OpenInput): string[] {
  const texts = [input.title, input.brief, input.rules.allowed ?? "", input.rules.credit ?? ""];
  for (const reward of input.rules.rewards ?? []) texts.push(reward.label);
  for (const value of Object.values(input.config)) {
    if (typeof value === "string") texts.push(value);
    else if (Array.isArray(value)) for (const item of value) if (typeof item === "string") texts.push(item);
  }
  return texts.filter((t) => t.trim().length >= 3);
}

export function usePublishOpenDrop() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: OpenInput): Promise<OpenResult> => {
      await ensureAccount("open");
      if (!input.asDraft) {
        const check = await precheck("drop", dropTexts(input));
        if (check.verdict === "hold") return { held: true, category: check.category };
      }
      const { data, error } = await getSupabase().rpc("open_drop", {
        p_type: input.type, p_title: input.title, p_brief: input.brief,
        p_config: input.config as Json, p_rules: { ...input.rules, owner_terms_accepted: input.ownerTerms } as Json,
        p_cover: input.cover as Json, p_closes_at: input.closesAt, p_publish: !input.asDraft,
      });
      if (error) throw error;
      if (!data) throw new AppError("unknown");
      return { held: false, drop: toDrop(data) };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}
