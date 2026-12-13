"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { InsightFilters } from "@/insights/api";
import { ASK_SUGGESTIONS, type AskCard } from "@/insights/ask-core";

/**
 * "Ask your data": an AI analyst grounded only on this page's insights_pulse JSON
 * (/api/insights/ask). A side panel at desktop, a bottom sheet on phones. Each answer carries
 * "from: <card>" chips that scroll to the card it read. Hidden when the AI is switched off.
 */

const CARD_TARGET: Record<AskCard, { testId: string; label: string }> = {
  kpis: { testId: "insights-kpis", label: "KPIs" },
  decisions: { testId: "insights-summary", label: "Decisions" },
  trend: { testId: "insights-trend", label: "Trend" },
  funnel: { testId: "insights-funnel", label: "Funnel" },
  demand: { testId: "insights-demand", label: "Demand" },
  moving: { testId: "insights-moving", label: "Moving now" },
  overlap: { testId: "insights-overlap", label: "Fans in common" },
  colourways: { testId: "insights-colourways", label: "Colourways" },
  drops: { testId: "insights-drops-table", label: "Drops compared" },
  made_real: { testId: "insights-made-real", label: "Made real" },
};

type Turn = { q: string; a?: { answer: string; cites: AskCard[]; cant_tell: boolean }; error?: string };

function sinceOf(w: InsightFilters["window"]): string | null {
  const ms = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000, all: null }[w];
  return ms === null ? null : new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
}

export function AskPanel({ filters }: { filters: InsightFilters }) {
  const enabled = useQuery({
    queryKey: ["insights-ask-enabled"],
    staleTime: 5 * 60_000,
    queryFn: async () => ((await (await fetch("/api/insights/ask")).json()) as { ai?: boolean }).ai === true,
  });
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns]);
  if (!enabled.data) return null;

  const ask = async (q: string) => {
    const question = q.trim();
    if (question.length < 3 || busy) return;
    setBusy(true);
    setText("");
    setTurns((t) => [...t, { q: question }]);
    let next: Turn = { q: question };
    try {
      const res = await fetch("/api/insights/ask", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, owner: filters.owner, drop: filters.drop, type: filters.type, since: sinceOf(filters.window), self: !!filters.self }),
      });
      const body = (await res.json().catch(() => null)) as (Turn["a"] & { error?: string }) | null;
      if (res.status === 401) next = { q: question, error: "Sign in to ask your data." };
      else if (!res.ok || !body || body.error) next = { q: question, error: res.status === 429 ? "The analyst is resting for a moment. Try again shortly." : "The analyst is unavailable right now." };
      else next = { q: question, a: { answer: body.answer, cites: body.cites ?? [], cant_tell: body.cant_tell } };
    } catch {
      next = { q: question, error: "The analyst is unavailable right now." };
    }
    setTurns((t) => [...t.slice(0, -1), next]);
    setBusy(false);
  };

  const jump = (card: AskCard) => {
    const el = document.querySelector(`[data-testid="${CARD_TARGET[card].testId}"]`);
    if (!el) return;
    if (window.matchMedia("(max-width: 1023px)").matches) setOpen(false);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.animate?.([{ boxShadow: "0 0 0 2px var(--ai)" }, { boxShadow: "0 0 0 2px transparent" }], { duration: 1600 });
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="insights-ask-open"
        className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-ai-soft px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--ai)] print:hidden">
        <Sparkles size={15} strokeWidth={1.75} aria-hidden className="text-ai" />
        Ask your data
        <span className="rounded-tag bg-ai px-1 text-[0.625rem] font-bold leading-4 text-[#16121f]">AI</span>
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true" aria-label="Ask your data">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 lg:bg-black/20" onClick={() => setOpen(false)} />
          <aside data-testid="insights-ask"
            className={clsx("absolute flex flex-col bg-surface shadow-1",
              "inset-x-0 bottom-0 max-h-[80dvh] rounded-t-sheet",
              "lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[420px] lg:rounded-none")}>
            <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <Sparkles size={18} strokeWidth={1.75} aria-hidden className="text-ai" />
                <h2 className="font-sans text-label font-semibold">Ask your data</h2>
                <span className="rounded-tag bg-ai px-1.5 text-[0.6875rem] font-bold leading-5 text-[#16121f]">AI</span>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-pill hover:bg-sunken">
                <X size={18} aria-hidden />
              </button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
              <p className="text-caption text-ink-2">Answers come only from the numbers on this page; every number is checked against them. If the data can&apos;t tell, it says so.</p>
              {turns.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {ASK_SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => void ask(s)} data-testid="insights-ask-suggestion"
                      className="rounded-field bg-sunken px-3 py-2.5 text-left text-label text-ink shadow-[inset_0_0_0_1px_var(--line-2)] hover:shadow-[inset_0_0_0_1px_var(--ai)]">{s}</button>
                  ))}
                </div>
              ) : null}
              {turns.map((t, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <p className="self-end rounded-field bg-sunken px-3 py-2 text-label text-ink">{t.q}</p>
                  {t.a ? (
                    <div data-testid="insights-ask-answer" className="flex flex-col gap-2 rounded-field bg-ai-soft px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--ai)]">
                      <p className="text-body text-ink [text-wrap:pretty]">{t.a.answer}</p>
                      {t.a.cites.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {t.a.cites.map((c) => (
                            <button key={c} type="button" onClick={() => jump(c)} className="rounded-pill bg-surface px-2.5 py-1 text-[0.75rem] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">
                              from: {CARD_TARGET[c].label}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <p className="text-[0.6875rem] text-ink-2">AI · Claude Haiku · numbers checked against this page</p>
                    </div>
                  ) : t.error ? (
                    <p className="text-caption text-ink-2">{t.error}</p>
                  ) : (
                    <p role="status" className="text-caption text-ink-2">Reading the numbers…</p>
                  )}
                </div>
              ))}
              <div ref={end} />
            </div>
            <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Ask about fans, cities, demand…" aria-label="Your question"
                className="h-11 min-w-0 flex-1 rounded-field bg-sunken px-3 text-label text-ink shadow-[inset_0_0_0_1px_var(--line)] focus:outline-none focus:shadow-ring-focus" />
              <button type="submit" disabled={busy || text.trim().length < 3} className="h-11 rounded-pill bg-ink px-4 text-chip text-paper disabled:opacity-40">Ask</button>
            </form>
          </aside>
        </div>
      ) : null}
    </>
  );
}
