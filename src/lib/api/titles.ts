"use client";

import { useMutation } from "@tanstack/react-query";
import type { TitleIdea, TitlesResult } from "@/ai/titles/recommend";
import type { TitleMode } from "@/ai/titles/prompt";
import { ensureAccount } from "@/lib/auth/actions";
import { AiRouteError } from "@/lib/api/ai";

export type { TitleIdea, TitleMode, TitlesResult };

/**
 * "Name the song" title ideas (POST /api/ai/titles): the minimal hook the song_title tool wires
 * from ops/design/tools/song_title/BUILD_SPEC.md. Asking never changes the draft; the fan stays
 * the author and an idea enters the draft only through `tryIdea`, on their tap.
 *
 *   const ideas = useTitleIdeas();
 *   ideas.mutate({ dropId, mode: "style", draft: draft.title });
 *   ideas.data?.ideas  // 5 × { title, why, cues, source, score, checks, passes }
 *   ideas.data?.notice // shown when the ideas come from rules or the style was not possible
 *   onTry={() => setDraft(tryIdea(draft, idea))}
 */
export function useTitleIdeas() {
  return useMutation({
    mutationFn: async (input: { dropId: string; mode: TitleMode; draft?: string }): Promise<TitlesResult> => {
      await ensureAccount("spark");
      let response: Response;
      try {
        response = await fetch("/api/ai/titles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ drop_id: input.dropId, mode: input.mode, draft: input.draft ?? "" }),
        });
      } catch {
        throw new AiRouteError("network", "You're offline. Keep writing your own title.");
      }
      const data = (await response.json().catch(() => ({}))) as Partial<TitlesResult> & { error?: string; message?: string };
      if (!response.ok || !Array.isArray(data.ideas)) {
        throw new AiRouteError(
          data.error ?? "ai_unavailable",
          data.message ?? (response.status === 429 ? "One moment: ask again in a few seconds." : "Title ideas are resting — you can keep writing your own."),
        );
      }
      return data as TitlesResult;
    },
  });
}

/** The draft with the idea's title in it: call only on the fan's Try tap. The cover stays theirs. */
export function tryIdea<T extends { title?: string; lang?: string }>(draft: T, idea: Pick<TitleIdea, "title" | "lang">): T {
  return { ...draft, title: idea.title, lang: idea.lang };
}
