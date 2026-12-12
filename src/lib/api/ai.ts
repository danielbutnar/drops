"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DropDraft } from "@/ai/draft";
import { precheck } from "@/ai/precheck";
import type { DropRules } from "@/drops/rules";
import { ensureAccount } from "@/lib/auth/actions";
import type { Json } from "@/lib/database.types";
import { AppError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";
import { toDrop, type Drop } from "@/lib/types";

export type { DropDraft };

/** A failure from an AI route, with the calm sentence to show. */
export class AiRouteError extends Error {
  constructor(public readonly code: string, public readonly friendly: string) {
    super(code);
    this.name = "AiRouteError";
  }
}

export type DraftTypeInput = { key: string; label: string; blurb: string; example: Record<string, unknown> };

/** "Describe it in one sentence": Sonnet drafts the whole Drop (POST /api/ai/draft). */
export function useDraftDrop() {
  return useMutation({
    mutationFn: async (input: { sentence: string; types: DraftTypeInput[] }): Promise<DropDraft> => {
      await ensureAccount();
      let response: Response;
      try {
        response = await fetch("/api/ai/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
      } catch {
        throw new AiRouteError("network", "You're offline. Pick a type below and fill it in yourself.");
      }
      const data = (await response.json().catch(() => ({}))) as { draft?: DropDraft; error?: string; message?: string };
      if (!response.ok || !data.draft) {
        throw new AiRouteError(data.error ?? "ai_unavailable", data.message ?? "The drafting helper is resting — pick a type below and fill it in yourself.");
      }
      return data.draft;
    },
  });
}

export type PublishInput = {
  type: string;
  title: string;
  brief: string;
  config: Record<string, unknown>;
  rules: Partial<DropRules>;
  closesInHours: number;
  /** Save without publishing (used after a moderation hold). */
  asDraft?: boolean;
  /** The owner ticked the owner terms (open_drop refuses without it). */
  ownerTerms: boolean;
};
export type PublishResult = { held: true; category: string | null } | { held: false; drop: Drop };

/** The words of a Drop that the moderation check reads. */
function dropTexts(input: PublishInput): string[] {
  const texts = [input.title, input.brief, input.rules.allowed ?? "", input.rules.credit ?? ""];
  for (const reward of input.rules.rewards ?? []) texts.push(reward.label);
  for (const value of Object.values(input.config)) {
    if (typeof value === "string") texts.push(value);
    else if (Array.isArray(value)) for (const item of value) if (typeof item === "string") texts.push(item);
  }
  return texts.filter((t) => t.trim().length >= 3);
}

/**
 * Publish a Drop through open_drop, after the AI moderation check. A hold returns
 * { held: true } without writing anything; the screen then offers "Save as draft".
 */
export function usePublishDrop() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PublishInput): Promise<PublishResult> => {
      await ensureAccount();
      if (!input.asDraft) {
        const check = await precheck("drop", dropTexts(input));
        if (check.verdict === "hold") return { held: true, category: check.category };
      }
      // Computed at the moment of publishing (never during render).
      const closesAt = new Date(Date.now() + input.closesInHours * 3_600_000).toISOString();
      const { data, error } = await getSupabase().rpc("open_drop", {
        p_type: input.type, p_title: input.title, p_brief: input.brief,
        p_config: input.config as Json, p_rules: { ...input.rules, owner_terms_accepted: input.ownerTerms } as Json, p_cover: {} as Json,
        p_closes_at: closesAt, p_publish: !input.asDraft,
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
