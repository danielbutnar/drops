"use client";

/**
 * Title ideas for "Name the song" (the HACKSTAGE ask: ideas "in the artist's style" or in
 * general). Five ideas stream in one by one from POST /api/ai/titles; each says why, naming the
 * artist's real released titles it echoes, and how it scores on this Drop's checks. Try puts it
 * in the fan's title (through the sheet, which keeps their own title one tap away and tags the
 * entry AI-assisted); nothing is ever posted for them. When the AI is off, labelled rules answer.
 */
import clsx from "clsx";
import { Check, Coffee, ExternalLink, RotateCw, Sparkles, Undo2 } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { AiTag } from "@/drops/types/shared/ui";
import type { CreateProps } from "@/drops/types/types";
import { tryIdea, useTitleIdeas, type TitleIdea, type TitleMode } from "@/lib/api/titles";
import type { SongConfig, SongEntry } from "./model";

const IDEAS = 5;

/** "INNA's", "The Motans'" */
const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/** The why, with the released titles it names set apart as titles („Echo”). */
function Why({ text, cites }: { text: string; cites: string[] }) {
  if (cites.length === 0) return <>{text}</>;
  const escaped = cites.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const re = new RegExp(`['‘“"„]?(${escaped.join("|")})['’”"]?`, "giu");
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    parts.push(text.slice(last, m.index));
    parts.push(<span key={m.index} className="mx-px rounded-tag bg-sunken px-1 py-px font-medium text-ink shadow-[inset_0_0_0_1px_var(--line)]">{m[1]}</span>);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

function IdeaRow({ idea, index, inDraft, onTry, onBack }: { idea: TitleIdea; index: number; inDraft: boolean; onTry: () => void; onBack: (() => void) | null }) {
  const passing = idea.checks.filter((c) => c.ok).length;
  const all = passing === idea.checks.length;
  return (
    <li data-testid="title-idea" data-source={idea.source} data-in-draft={inDraft || undefined}
      className={clsx("flex items-start gap-3 border-t border-line px-3.5 py-3 motion-safe:animate-rise",
        idea.source === "ai" ? "shadow-[inset_2px_0_0_var(--ai)]" : "shadow-[inset_2px_0_0_var(--line-2)]")}>
      <span aria-hidden className="nums mt-0.5 w-4 shrink-0 text-right font-mono text-mono text-ink-3">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2">
          <span data-testid="title-idea-title" className="break-words text-[1.0625rem] font-semibold leading-6 text-ink">„{idea.title}”</span>
          {idea.source === "ai" ? <AiTag>AI</AiTag> : (
            <span className="rounded-tag bg-sunken px-1.5 text-[11px] font-semibold leading-5 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">RULES · NOT AI</span>
          )}
        </p>
        {idea.why ? <p className="mt-0.5 text-caption text-ink-2"><Why text={idea.why} cites={idea.cites} /></p> : null}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-testid="title-idea-score" className={clsx("nums font-mono text-mono", all ? "text-ok" : "text-ink-2")}>
            {passing}/{idea.checks.length}<span className="sr-only"> checks pass</span>
          </span>
          {idea.checks.map((c) => (
            <span key={c.label} title={c.hint} className={clsx("inline-flex items-center gap-0.5 text-[12px] leading-5", c.ok ? "text-ink-2" : "text-ink-3")}>
              {c.ok ? <Check size={12} strokeWidth={2.5} aria-hidden className="text-ok" /> : <span aria-hidden className="mx-1 size-1 rounded-pill bg-ink-3" />}
              {c.label}<span className="sr-only">{c.ok ? " passes" : ` not yet: ${c.hint}`}</span>
            </span>
          ))}
          {idea.fixes.length > 0 ? <span className="text-[11px] leading-5 text-ink-3">Spelling fixed: {idea.fixes.join(", ")}</span> : null}
        </p>
      </div>
      {inDraft ? (
        <div className="flex w-[5.5rem] shrink-0 flex-col items-center gap-1 text-center">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] leading-3 text-ok"><Check size={12} strokeWidth={2.5} aria-hidden />IN YOUR TITLE</span>
          {onBack ? (
            <button type="button" data-testid="title-ideas-back" onClick={onBack}
              className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-field px-1 py-1 text-[0.75rem] font-semibold leading-4 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-ink">
              <Undo2 size={14} aria-hidden /> Back to my title
            </button>
          ) : null}
        </div>
      ) : <Button size="sm" variant="secondary" className="shrink-0" data-testid="title-idea-try" onClick={onTry}>Try</Button>}
    </li>
  );
}

function SkeletonRow({ index }: { index: number }) {
  return (
    <li aria-hidden data-testid="title-idea-skeleton" className="flex items-start gap-3 border-t border-line px-3.5 py-3">
      <span className="nums mt-0.5 w-4 shrink-0 text-right font-mono text-mono text-ink-3">{index + 1}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
        <span className="h-4 w-2/5 rounded-tag bg-sunken motion-safe:animate-skeleton" />
        <span className="h-3 w-11/12 rounded-tag bg-sunken motion-safe:animate-skeleton" />
        <span className="h-3 w-3/5 rounded-tag bg-sunken motion-safe:animate-skeleton" />
      </div>
      <span className="h-11 w-16 shrink-0 rounded-pill bg-sunken motion-safe:animate-skeleton" />
    </li>
  );
}

/** Seconds since the ask, ticking while the ideas stream (the wait never looks frozen). */
function useElapsed(running: boolean, started: number | null) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running || started === null) return;
    const tick = () => setNow(performance.now() - started);
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [running, started]);
  return now;
}

export function TitleIdeas({ drop, value, onChange, assist }: Pick<CreateProps<SongConfig, SongEntry>, "drop" | "value" | "onChange" | "assist">) {
  const artist = drop.config.artist.trim();
  const ideas = useTitleIdeas(drop.id, artist ? "style" : "general");
  const loading = ideas.status === "loading";
  const elapsed = useElapsed(loading, ideas.timing?.started ?? null);
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const catalogue = ideas.result?.catalogue ?? ideas.start?.catalogue ?? null;
  const notice = ideas.result?.notice ?? ideas.start?.notice ?? null;
  const asked = ideas.status !== "idle";
  const modes: { key: TitleMode; label: string }[] = [
    ...(artist ? [{ key: "style" as const, label: `In ${possessive(artist)} style` }] : []),
    { key: "general", label: artist ? "General" : "From the brief" },
  ];
  // Every idea shown came from the rules (AI off, resting or no answer): no lilac tag on top.
  const fromRules = ideas.result ? ideas.result.source === "rules" : ideas.start ? !ideas.start.ai : false;
  const shown = ideas.ideas.map((i) => i.title);
  const isTried = (idea: TitleIdea) => value.title.trim().toLowerCase() === idea.title.trim().toLowerCase();
  // Back to the fan's own title sits on the tried row; once they edit it, it moves to the top.
  const backOnTop = assist?.back && !ideas.ideas.some(isTried) ? assist.back : null;
  const onTry = (idea: TitleIdea) => {
    const next = tryIdea(value, idea);
    if (assist) assist.tryIdea(next);
    else onChange(next);
  };

  const status = loading
    ? ideas.ideas.length === 0
      ? ideas.start?.catalogue && ideas.mode === "style"
        ? `Reading ${possessive(ideas.start.catalogue.artist)} ${ideas.start.catalogue.count} released titles… ${seconds(elapsed)}`
        : ideas.start && !ideas.start.ai ? "Building ideas from the brief…"
          : ideas.mode === "style" && artist ? `Reading ${possessive(artist)} released titles… ${seconds(elapsed)}` : `Reading the brief… ${seconds(elapsed)}`
      : `${ideas.ideas.length} of ${IDEAS} ideas · ${seconds(elapsed)}`
    : ideas.status === "done"
      ? ideas.timing?.done ? `${ideas.ideas.length} ideas in ${seconds(ideas.timing.done)}` : `${ideas.ideas.length} ideas`
      : null;

  return (
    <section aria-label="Title ideas" data-testid="title-ideas" className="overflow-hidden rounded-card bg-paper shadow-1">
      <div className="flex flex-col gap-3 px-3.5 pb-3.5 pt-3">
        <div className="flex items-center gap-2">
          <Sparkles size={16} aria-hidden className={fromRules ? "text-ink-3" : "text-ai"} />
          <h3 className="font-display text-title">Title ideas</h3>
          <span className="ml-auto">
            {fromRules
              ? <span data-testid="title-ideas-not-ai" className="rounded-tag bg-sunken px-1.5 text-[11px] font-semibold leading-5 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">NOT AI</span>
              : <AiTag>AI</AiTag>}
          </span>
        </div>
        <div role="radiogroup" aria-label="Kind of ideas" className="grid grid-flow-col auto-cols-fr gap-1 rounded-pill bg-sunken p-1">
          {modes.map((m) => {
            const on = ideas.mode === m.key;
            return (
              <button key={m.key} type="button" role="radio" aria-checked={on} data-testid="title-ideas-mode" data-mode={m.key}
                onClick={() => { if (!on) ideas.show(m.key, value.title); }}
                className={clsx("min-h-11 min-w-0 rounded-pill px-3 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-paper" : "text-ink-2 hover:text-ink")}>
                <span className="line-clamp-2">{m.label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-caption text-ink-2">
          {ideas.mode === "style"
            ? `Shaped like ${possessive(artist)} own titles: their languages, length and imagery. Never one of their songs.`
            : "From the brief and the mood, with no artist's style."}
        </p>
        {ideas.mode === "style" && catalogue && catalogue.recent?.length ? (
          <div data-testid="title-ideas-catalogue" className="flex flex-col gap-1.5">
            <p className="text-caption text-ink-3">Learned from {possessive(catalogue.artist)} {catalogue.count} released titles. Newest:</p>
            <ul className="flex flex-wrap gap-1">
              {catalogue.recent.map((t) => (
                <li key={t.title} className="rounded-tag bg-sunken px-1.5 text-[12px] leading-6 text-ink-2">
                  {t.title}{t.year ? <span className="nums ml-1 font-mono text-[10px] text-ink-3">’{String(t.year).slice(2)}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!asked || ideas.status === "error" ? (
          <Button variant="secondary" size="sm" block data-testid="title-ideas-ask" icon={<Sparkles size={16} aria-hidden className="text-ai" />}
            onClick={() => ideas.ask(ideas.mode, value.title)}>
            {ideas.status === "error" ? "Ask again" : "Get 5 title ideas"}
          </Button>
        ) : null}
        {status ? (
          <p aria-live="polite" data-testid="title-ideas-status" className="nums flex items-center gap-2 font-mono text-mono text-ink-2">
            {loading ? <span aria-hidden className="size-1.5 rounded-pill bg-ai motion-safe:animate-skeleton" /> : null}
            <span className="min-w-0 flex-1">{status}</span>
            {ideas.status === "done" ? (
              <button type="button" data-testid="title-ideas-again" onClick={() => ideas.ask(ideas.mode, value.title, shown)}
                className="inline-flex min-h-11 items-center gap-1.5 font-sans text-chip text-ink-2 hover:text-ink">
                <RotateCw size={14} aria-hidden /> New ideas
              </button>
            ) : null}
          </p>
        ) : null}
        {backOnTop ? (
          <button type="button" data-testid="title-ideas-back" onClick={backOnTop}
            className="inline-flex min-h-11 items-center gap-2 self-start text-[0.875rem] font-semibold text-ink-2 hover:text-ink">
            <Undo2 size={16} aria-hidden /> Back to my title
          </button>
        ) : null}
        {notice ? (
          <p data-testid="title-ideas-notice" className="flex items-start gap-2 rounded-field bg-sunken px-3 py-2.5 text-caption text-ink-2">
            <Coffee size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />{notice}
          </p>
        ) : null}
        {ideas.status === "error" && ideas.error ? (
          <p data-testid="title-ideas-error" className="flex items-start gap-2 text-caption text-ink-2">
            <Coffee size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />{ideas.error.message}
          </p>
        ) : null}
      </div>

      {ideas.ideas.length > 0 || loading ? (
        <ol aria-label="Ideas" aria-busy={loading} data-testid="title-ideas-list">
          {ideas.ideas.map((idea, i) => (
            <IdeaRow key={`${idea.source}:${idea.title}`} idea={idea} index={i}
              inDraft={isTried(idea)} onTry={() => onTry(idea)} onBack={assist?.back ?? null} />
          ))}
          {loading ? Array.from({ length: Math.max(0, IDEAS - ideas.ideas.length) }, (_, i) => <SkeletonRow key={i} index={ideas.ideas.length + i} />) : null}
        </ol>
      ) : null}

      {ideas.ideas.length > 0 ? (
        <div className="border-t border-line">
          <p className="px-3.5 py-2.5 text-caption text-ink-3">
            Try puts it in your title to edit. Posting an idea tags your entry AI-assisted.
            {ideas.mode === "style" && catalogue ? (
              <> {fromRules ? "Rules" : "AI ideas"} from {possessive(catalogue.artist)} {catalogue.count} released titles (titles only, never lyrics), not from {catalogue.artist}. Source:{" "}
                <a href={catalogue.source_url} target="_blank" rel="noreferrer noopener" data-testid="title-ideas-source"
                  className="inline-flex items-center gap-1 underline">{catalogue.source_name}<ExternalLink size={12} aria-hidden /></a>, read {catalogue.checked_on}.
              </>
            ) : null}
          </p>
        </div>
      ) : null}
    </section>
  );
}
