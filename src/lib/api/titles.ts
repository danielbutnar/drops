"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TitleIdea, TitlesResult, TitlesStart } from "@/ai/titles/recommend";
import type { TitleMode } from "@/ai/titles/prompt";
import { ensureAccount } from "@/lib/auth/actions";

export type { TitleIdea, TitleMode, TitlesResult, TitlesStart };

export type IdeasStatus = "idle" | "loading" | "done" | "error";
export type IdeasState = {
  status: IdeasStatus;
  mode: TitleMode;
  /** Known at once: the mode used, whether AI answers, the catalogue it learns from. */
  start: TitlesStart | null;
  /** The ideas so far: streamed one by one, then the final list. */
  ideas: TitleIdea[];
  result: TitlesResult | null;
  /** Why there are no ideas: "signin", "busy", "resting" or "offline", with the sentence to show. */
  error: { code: string; message: string } | null;
  /** When the ask started and when the first idea and the end arrived (ms), for the progress line. */
  timing: { started: number; first: number | null; done: number | null } | null;
};

type Cache = Partial<Record<TitleMode, TitlesResult>>;
const cacheKey = (dropId: string) => `drops:titles:${dropId}`;
function readCache(dropId: string): Cache {
  try {
    return JSON.parse(sessionStorage.getItem(cacheKey(dropId)) ?? "{}") as Cache;
  } catch {
    return {};
  }
}

const IDLE = (mode: TitleMode): IdeasState => ({ status: "idle", mode, start: null, ideas: [], result: null, error: null, timing: null });

/**
 * "Name the song" title ideas (POST /api/ai/titles, streamed as NDJSON): the ideas paint one by
 * one while the model writes them. Asking never changes the draft; the fan stays the author and
 * an idea enters the draft only through `tryIdea`, on their tap. Each mode's last answer is kept
 * for the session, so switching back to it costs nothing.
 *
 *   const ideas = useTitleIdeas(drop.id, "style");
 *   ideas.ask("style", draft.title)   // or ideas.show("general") to switch (asks if never asked)
 *   ideas.ask("style", draft.title, shown)  // New ideas: never repeats the ones already shown
 *   ideas.ideas                       // 0..5 × { title, why, cites, checks, score, source, fixes }
 */
export function useTitleIdeas(dropId: string, initialMode: TitleMode) {
  const [state, setState] = useState<IdeasState>(() => {
    if (typeof window === "undefined") return IDLE(initialMode);
    const cached = readCache(dropId)[initialMode];
    return cached ? { ...IDLE(initialMode), status: "done", ideas: cached.ideas, result: cached } : IDLE(initialMode);
  });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(async (mode: TitleMode, draft: string, avoid: string[] = []) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const started = performance.now();
    setState({ ...IDLE(mode), status: "loading", timing: { started, first: null, done: null } });
    const fail = (code: string, message: string) => {
      if (!controller.signal.aborted) setState((s) => ({ ...s, status: "error", error: { code, message } }));
    };
    try {
      await ensureAccount("ideas");
    } catch {
      return fail("signin", "Title ideas come with an account: join in one tap, or keep writing your own.");
    }
    let response: Response;
    try {
      response = await fetch("/api/ai/titles", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        body: JSON.stringify({ drop_id: dropId, mode, draft, avoid: avoid.slice(0, 20) }),
        signal: controller.signal,
      });
    } catch {
      return fail("offline", "You're offline. Keep writing your own title.");
    }
    if (!response.ok || !response.body) {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      return response.status === 429
        ? fail("busy", "One moment: ask again in a few seconds.")
        : fail("resting", body.message ?? "Title ideas are resting — you can keep writing your own.");
    }

    const finish = (result: TitlesResult) => {
      setState((s) => ({ ...s, status: "done", ideas: result.ideas, result, timing: s.timing && { ...s.timing, done: performance.now() - s.timing.started } }));
      try {
        sessionStorage.setItem(cacheKey(dropId), JSON.stringify({ ...readCache(dropId), [mode]: result }));
      } catch { /* private mode: no session cache */ }
    };
    const onEvent = (event: Record<string, unknown>) => {
      if (event.type === "start") {
        setState((s) => ({ ...s, start: event as unknown as TitlesStart }));
      } else if (event.type === "idea") {
        setState((s) => ({
          ...s,
          ideas: [...s.ideas, event.idea as TitleIdea],
          timing: s.timing && s.timing.first === null ? { ...s.timing, first: performance.now() - s.timing.started } : s.timing,
        }));
      } else if (event.type === "done") {
        finish(event.result as TitlesResult);
      } else if (event.type === "error") {
        fail("resting", typeof event.message === "string" ? event.message : "Title ideas are resting — you can keep writing your own.");
      }
    };

    try {
      if (!(response.headers.get("content-type") ?? "").includes("ndjson")) {
        finish((await response.json()) as TitlesResult);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) onEvent(JSON.parse(line) as Record<string, unknown>);
          newline = buffer.indexOf("\n");
        }
      }
      if (buffer.trim()) onEvent(JSON.parse(buffer) as Record<string, unknown>);
      setState((s) => (s.status === "loading" ? { ...s, status: "error", error: { code: "offline", message: "The ideas stopped halfway. Ask again." } } : s));
    } catch {
      fail("offline", "The ideas stopped halfway. Ask again.");
    }
  }, [dropId]);

  /** Switch the mode: shows that mode's last answer, or asks if it was never asked. */
  const show = useCallback((mode: TitleMode, draft: string) => {
    const cached = readCache(dropId)[mode];
    if (cached) {
      abort.current?.abort();
      setState({ ...IDLE(mode), status: "done", ideas: cached.ideas, result: cached });
    } else {
      void ask(mode, draft);
    }
  }, [ask, dropId]);

  return { ...state, ask, show };
}

/** The draft with the idea's title in it: call only on the fan's Try tap. The cover stays theirs. */
export function tryIdea<T extends { title?: string; lang?: string }>(draft: T, idea: Pick<TitleIdea, "title" | "lang">): T {
  return { ...draft, title: idea.title, lang: idea.lang };
}
