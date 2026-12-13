"use client";

/**
 * The full-page rules screen (product owner, 12 Dec): before anyone takes part, the whole deal in
 * one place — what you get, the exact credit, how it works, the full terms — and one tick to
 * accept it. Read-only from the Drop page's "Read all". Acceptance is remembered per Drop and
 * user (localStorage; the create RPC still records it with every entry).
 */
import { QUALITY_COPY, qualityBar } from "@/drops/quality";
import { ArrowDown, ArrowLeft, Clock, FileText, Gift, PenLine, Repeat2, ShieldCheck, Sparkles, Trophy, Vote } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Avatar, VerifiedTick, plural } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { conceptRewardLine, fundedLine, promiseLine, sponsorOf } from "@/drops/clarity";
import { isDemoConcept } from "@/drops/types/shared/credits";
import { AiTag } from "@/drops/types/shared/ui";
import { artStyleVars, coverArtOf } from "@/drops/cover-art";
import { useDialogFocus } from "@/components/ui/Sheet";
import { fillHandle } from "@/drops/components/credit";
import { buildTerms } from "@/drops/rules";
import type { DropWithOwner } from "@/lib/types";

const KEY = (dropId: string, userId: string | null) => `drops:rules:${dropId}:${userId ?? "anon"}`;

export function hasAcceptedRules(dropId: string, userId: string | null): boolean {
  try {
    return window.localStorage.getItem(KEY(dropId, userId)) === "1";
  } catch {
    return false;
  }
}

/** Read to the end once on this device: the tick is open right away next time (per Drop, Daniel 13 Dec). */
const READ_KEY = (dropId: string) => `drops:rules-read:${dropId}`;
const onStorage = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
function useReadBefore(dropId: string): boolean {
  return useSyncExternalStore(onStorage, () => {
    try {
      return window.localStorage.getItem(READ_KEY(dropId)) === "1";
    } catch {
      return false;
    }
  }, () => false);
}

export function rememberRules(dropId: string, userId: string | null): void {
  try {
    window.localStorage.setItem(KEY(dropId, userId), "1");
  } catch {
    // Private mode: the screen simply asks again next time.
  }
}

/** "Write it" → "Start writing", "Name it" → "Start naming", "Book it" → "Start booking". */
export function startLabel(verb: string | undefined): string {
  const word = (verb ?? "").split(" ")[0].toLowerCase();
  if (word === "") return "Start";
  // "Wear it" is merch: what you do first is design the garment.
  if (word === "wear") return "Start designing";
  const stem = word.endsWith("e") && !word.endsWith("ee") ? word.slice(0, -1) : word;
  return `Start ${stem}ing`;
}

const DECISION: Record<string, (n: number, threshold: number) => string> = {
  crowd: (_n, t) => `Most votes wins when the Drop closes${t > 0 ? `, with at least ${plural(t, "vote")}` : ""}. Below that, it closes without a winner and says so.`,
  artist_pick: (n) => `When the Drop closes, the fans' top ${n} go to the owner, who picks the winner.`,
  live_final: (n) => `The top ${n} go to a live final: one vote each, the split stays hidden until the owner closes it.`,
};

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <h2 className="flex items-center gap-2 font-display text-[1.375rem] uppercase leading-6">
        <span className="flex h-8 w-8 items-center justify-center rounded-well bg-sunken text-ink">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-line pt-3 first-of-type:border-t-0 first-of-type:pt-0">
      <span className="mt-0.5 shrink-0 text-ink-2">{icon}</span>
      <div className="min-w-0">
        <p className="text-micro uppercase text-ink-2">{label}</p>
        <div className="text-body">{children}</div>
      </div>
    </div>
  );
}

export function RulesScreen({ drop, typeLabel, verb, termsContext, viewerHandle, demo, mode, accepted, onAccept, onClose }: {
  drop: DropWithOwner; typeLabel: string; verb?: string; termsContext: string; viewerHandle: string | null | undefined; demo: boolean;
  mode: "accept" | "read"; accepted: boolean; onAccept: () => void; onClose: () => void;
}) {
  const [ticked, setTicked] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // The tick opens only once the rules were scrolled to the very end (or fit without scrolling,
  // or were read to the end before on this device): accepting means having seen all of it.
  const end = useRef<HTMLDivElement>(null);
  const readBefore = useReadBefore(drop.id);
  const [reached, setReached] = useState(false);
  const [progress, setProgress] = useState(0);
  const readAll = readBefore || reached;
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog, onClose);
  const rules = { ...drop.rules, credit: fillHandle(drop.rules.credit, viewerHandle) };
  const sponsor = sponsorOf(drop.config);
  const terms = buildTerms({ ownerName: drop.owner.display_name, context: termsContext, rules });
  const closes = drop.closes_at ? new Date(drop.closes_at) : null;
  const decision = (DECISION[rules.decision] ?? DECISION.crowd)(rules.shortlist_size, rules.vote_threshold);

  useEffect(() => {
    const box = scroller.current;
    const mark = end.current;
    if (!box || !mark) return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setReached(true);
      setProgress(1);
      try {
        window.localStorage.setItem(READ_KEY(drop.id), "1");
      } catch {
        // Private mode: they scroll again next time.
      }
    }, { root: box, threshold: 0 });
    seen.observe(mark);
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = box.scrollHeight - box.clientHeight;
        setProgress((p) => Math.max(p, max <= 0 ? 1 : Math.min(1, box.scrollTop / max)));
      });
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      seen.disconnect();
      box.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [drop.id]);

  /** "Scroll to the end": one screen further, for keyboard, switch and screen-reader users too. */
  const readOn = () => {
    const box = scroller.current;
    if (!box) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollBy({ top: box.clientHeight * 0.85, behavior: reduce ? "auto" : "smooth" });
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    scroller.current?.focus();
    return () => { document.body.style.overflow = prev; };
  }, []);

  // The Drop's own palette (cover.art from /open), as on its card and page.
  const ownArt = coverArtOf(drop);
  return (
    <>
    <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-[70] hidden bg-dim lg:block" />
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Rules: ${drop.title}`} data-testid="drop-rules"
      className="fixed inset-0 z-[70] mx-auto flex w-full max-w-app flex-col bg-paper lg:inset-y-6 lg:max-w-[560px] lg:animate-modal lg:overflow-hidden lg:rounded-sheet lg:shadow-2">
      <div ref={scroller} tabIndex={0} role="region" aria-label="The rules, scroll to read them all" data-testid="drop-rules-scroll" className="min-h-0 flex-1 overflow-y-auto outline-none">
        <header className="art relative flex min-h-[260px] flex-col justify-between" style={ownArt ? (artStyleVars(ownArt) as CSSProperties) : undefined}>
          <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[55%] w-full" viewBox="0 0 100 50" preserveAspectRatio="xMidYMax slice">
            <defs>
              <linearGradient id="rules-sun" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--cream)" stopOpacity=".95" />
                <stop offset=".7" stopColor="var(--art-glow)" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="52" r="26" fill="url(#rules-sun)" />
            {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="0" y={37 + i * 3.1} width="100" height={0.5 + i * 0.5} fill="var(--art-a)" />)}
          </svg>
          <div className="relative flex items-center justify-between px-gutter pt-3">
            <button type="button" onClick={onClose} aria-label="Back to the Drop" className="glass flex h-11 w-11 items-center justify-center rounded-pill text-cream">
              <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
            </button>
            <span className="rounded-tag bg-cream px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">{typeLabel}</span>
          </div>
          <div className="relative scrim-b px-gutter pb-5 pt-14">
            <p className="text-micro uppercase text-ink-2">The rules · read before you {verb ? verb.toLowerCase().replace(/ it$/, "") : "enter"}</p>
            <h1 className="mt-1 font-serif text-display">{drop.title}</h1>
            <div className="mt-2 flex items-center gap-2">
              <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} size={28} />
              <span className="text-label">{drop.owner.display_name}</span>
              {drop.owner.verified ? <VerifiedTick className="text-cream" /> : null}
              {demo ? <span className="rounded-tag bg-art-chip px-2 py-0.5 text-micro uppercase text-cream">Demo concept</span> : null}
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-4 px-gutter pb-8 pt-4">
          {demo ? (
            <p className="rounded-field bg-sunken px-4 py-3 text-body text-ink-2">
              Demo concept for HACKSTAGE: nothing here is an official release, booking or product. {drop.owner.demo_note ?? ""}
            </p>
          ) : null}

          {drop.rules.ai_drafted ? (
            <p data-testid="rules-ai-drafted" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-2">
              <AiTag>AI-drafted</AiTag>
              <span>{drop.owner.display_name} drafted this Drop with the AI helper from one sentence, then reviewed and opened it.</span>
            </p>
          ) : null}

          <Section title="What you get" icon={<Gift size={18} strokeWidth={1.75} aria-hidden />}>
            {rules.rewards.length === 0 ? (
              <p className="text-body">The credit and the moment: your name on the result, no prize.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {rules.rewards.map((r, i) => (
                  <li key={i} className="flex items-start justify-between gap-3">
                    <span className="text-body">{fillHandle(r.label, viewerHandle)}{r.amount && !r.label.toLowerCase().includes(String(r.amount).toLowerCase()) ? ` (${r.amount})` : ""}</span>
                    <span className="mt-0.5 shrink-0 rounded-tag px-1.5 py-0.5 font-mono text-[0.6875rem] uppercase leading-4 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">{r.shared_along_chain ? "Chain" : "Winner"}</span>
                  </li>
                ))}
              </ul>
            )}
            <p data-testid="rules-reward-promise" className="text-caption text-ink-2">
              {isDemoConcept(drop) ? conceptRewardLine(drop.owner.display_name) : `${promiseLine(drop.owner.handle)}. ${drop.owner.display_name} funds and delivers every reward; Drops never holds money.`}
            </p>
            {sponsor ? <p data-testid="rules-funded-by" className="text-caption text-ink-2">{fundedLine(sponsor)}.</p> : null}
          </Section>

          <Section title="Your credit" icon={<PenLine size={18} strokeWidth={1.75} aria-hidden className="text-ink-2" />}>
            <p className="font-serif text-quote">&ldquo;{rules.credit}&rdquo;</p>
            <p className="text-caption text-ink-2">If a remix wins, the credit and any shared reward split along the chain: the winner 50%, the original 25%, everyone in between 25%. It is not a songwriting share.</p>
          </Section>

          <Section title="How it works" icon={<Trophy size={18} strokeWidth={1.75} aria-hidden />}>
            <Row icon={<Clock size={18} strokeWidth={1.75} aria-hidden />} label="Deadline">
              {closes ? `Closes ${closes.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Open until the owner closes it"}
            </Row>
            <Row icon={<Vote size={18} strokeWidth={1.75} aria-hidden />} label="Votes">
              {plural(rules.votes_per_user, "vote")} per fan. You can take a vote back while voting is open; you can&rsquo;t vote for your own entry.
            </Row>
            <Row icon={<Trophy size={18} strokeWidth={1.75} aria-hidden />} label="The winner">{decision}</Row>
            <Row icon={<Repeat2 size={18} strokeWidth={1.75} aria-hidden />} label="Remixes">
              {rules.remix_allowed ? "Anyone can remix an entry; a remix must change it, and the original stays credited in the chain." : "Remixes are off for this Drop."}
            </Row>
            <Row icon={<FileText size={18} strokeWidth={1.75} aria-hidden />} label="What's allowed">
              {rules.allowed !== "" ? rules.allowed : "Your own work only."} Up to {plural(rules.max_entries_per_user, "entry", "entries")} per fan.
            </Row>
            {qualityBar(drop.config) !== "open" ? (
              <Row icon={<ShieldCheck size={18} strokeWidth={1.75} aria-hidden />} label="Quality bar">
                <span data-testid="rules-quality-bar">{QUALITY_COPY[qualityBar(drop.config)].rule}.</span>
              </Row>
            ) : null}
          </Section>

          <Section title="The terms" icon={<ShieldCheck size={18} strokeWidth={1.75} aria-hidden />}>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-ink-2 marker:text-ink-3">
              {terms.split(/(?<=\.)\s+(?=[A-Z])/).map((sentence) => <li key={sentence}>{sentence}</li>)}
              <li>Every entry is checked automatically before it goes live; anything held goes live after a quick human check.</li>
              <li><Sparkles size={14} aria-hidden className="mr-1 inline align-[-2px]" />If you use an AI helper (title ideas, Spark), your entry is tagged &ldquo;AI-assisted&rdquo;. AI suggests; it never posts for you.</li>
            </ul>
          </Section>
          {mode === "read" && accepted ? <p className="text-center text-caption text-ink-2">You accepted these rules for this Drop.</p> : null}
        </div>
        {/* The very end of the rules: seeing it opens the tick. */}
        <div ref={end} aria-hidden data-testid="drop-rules-end" className="h-px" />
      </div>

      <footer className="shrink-0 border-t border-line bg-surface px-gutter pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        {mode === "accept" ? (
          <div className="flex flex-col gap-3">
            {readAll ? null : (
              <button type="button" onClick={readOn} data-testid="drop-rules-more" aria-describedby="rules-read-state"
                className="relative flex min-h-11 items-center justify-center gap-2 overflow-hidden rounded-field bg-sunken px-4 text-caption text-ink-2 hover:text-ink">
                <ArrowDown size={16} aria-hidden className="shrink-0" />
                Scroll to the end to accept
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
                  <span className="block h-full origin-left bg-ink-2 transition-transform duration-150" style={{ transform: `scaleX(${progress})` }} />
                </span>
              </button>
            )}
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={ticked && readAll} disabled={!readAll} aria-describedby="rules-read-state"
                onChange={(e) => setTicked(e.target.checked)} data-testid="drop-terms-accept" className="h-6 w-6 shrink-0 accent-[var(--ink)] disabled:opacity-40" />
              <span className={readAll ? "text-body" : "text-body text-ink-3"}>I accept the rules and terms</span>
            </label>
            <p id="rules-read-state" aria-live="polite" className="sr-only">
              {readAll ? "You reached the end of the rules; you can accept them now." : "Scroll to the end of the rules to accept them."}
            </p>
            <Button block disabled={!ticked || !readAll} onClick={onAccept} data-testid="drop-terms-continue">{startLabel(verb)}</Button>
          </div>
        ) : (
          <Button block variant="secondary" onClick={onClose}>Back to the Drop</Button>
        )}
      </footer>
    </div>
    </>
  );
}
