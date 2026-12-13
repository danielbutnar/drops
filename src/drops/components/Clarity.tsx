"use client";

/**
 * The shared pieces that make every Drop self-explanatory (ops/PRODUCT_MODEL.md §2–4, matched to
 * ops/polish-audit/card-mock.html). Used by the Drop page, the feed, Discover, profile grids and
 * desktop. The words come from drops/clarity.ts.
 *
 *   <AskBlock drop={drop} now={now} />     the 5 questions, in order (owner, ask, deal, status)
 *   <OwnerRow profile={drop.owner} />     avatar ≥ 40, name, verified, kind badge, "asks:" (+ demo tag)
 *   <Deal drop={drop} state={…} />        "You make" / "Winner gets" (past tense once it ended)
 *   <StatusChip status={dropStatus(drop, now)} />
 *   <StepsStrip drop={drop} state={…} />  1 Write your line → 2 The room votes → 3 Winner gets
 *   <EndedRibbon />, ENDED_ART            for ended cards and headers
 *   <CtaButton status={…} />              Volt only when you can act now
 */
import clsx from "clsx";
import Link from "next/link";
import { ArrowRight, Check, Flag, Gift, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, VerifiedTick } from "@/components/ui/Bits";
import {
  dropStatus, fundedLine, howItWorks, kindLabel, promiseLine, sponsorOf, winnerGets, youMake, type DropState, type DropStatusInfo, type StatusTone,
} from "@/drops/clarity";
import { isDemoConcept } from "@/drops/types/shared/credits";
import { RollingNumber } from "@/components/ui/RollingNumber";
import type { Drop, ProfileLite } from "@/lib/types";

/** Ended art: about 60% desaturated and a little darker. Put it on the art layer only. */
export const ENDED_ART = "[filter:saturate(.4)_brightness(.8)]";

export function KindBadge({ kind, className }: { kind: string | null | undefined; className?: string }) {
  return (
    <span data-testid="kind-badge" data-kind={kind ?? "fan"}
      className={clsx("inline-flex shrink-0 items-center rounded-[6px] px-[5px] font-sans text-[0.625rem] font-bold uppercase leading-[14px] tracking-[0.09em] text-cream shadow-[inset_0_0_0_1.5px_var(--line-2)]", className)}>
      {kindLabel(kind)}
    </span>
  );
}

/** In addition to the status, never instead of it. */
export function DemoTag({ className }: { className?: string }) {
  return (
    <span data-testid="demo-tag"
      className={clsx("inline-flex shrink-0 items-center rounded-[6px] border border-dashed border-ink-3 px-[5px] font-sans text-[0.625rem] font-bold uppercase leading-[14px] tracking-[0.09em] text-ink-2", className)}>
      Demo concept
    </span>
  );
}

/** The official account: the only owner with the verified tick (PRODUCT_MODEL §3.5). */
const OFFICIAL_HANDLE = "drops";

type OwnerProfile = Pick<ProfileLite, "handle" | "display_name" | "kind" | "avatar" | "verified"> & { demo_note?: string | null };

/** Who asks: a face and a name, never only a handle (PRODUCT_MODEL §2). */
export function OwnerRow({ profile, size = 44, verb = "asks:", demo = false, link = true, className }: {
  profile: OwnerProfile;
  /** Avatar size in px; never below 40. */
  size?: number;
  /** "asks:" while open, "asked:" once it ended; null hides the line. */
  verb?: string | null;
  /** Show the dashed DEMO CONCEPT tag after "asks:". */
  demo?: boolean;
  link?: boolean;
  className?: string;
}) {
  const px = Math.max(40, size);
  const body = (
    <>
      <span className="shrink-0 rounded-pill shadow-[0_0_0_2px_var(--paper),0_0_0_3.5px_rgba(246,246,241,.85)]">
        <Avatar name={profile.display_name} avatar={profile.avatar} size={px} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-sans text-[1.0625rem] font-semibold leading-5 tracking-[-0.01em]">{profile.display_name}</span>
          {profile.handle === OFFICIAL_HANDLE ? <VerifiedTick className="text-cream" /> : null}
          <KindBadge kind={profile.kind} />
        </span>
        {verb || demo ? (
          <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium leading-4 text-ink-2">
            {verb}
            {demo ? <DemoTag /> : null}
          </span>
        ) : null}
      </span>
    </>
  );
  const cls = clsx("flex min-w-0 items-center gap-2.5", className);
  return link
    ? <Link href={`/u/${profile.handle}`} data-testid="owner-row" className={cls}>{body}</Link>
    : <span data-testid="owner-row" className={cls}>{body}</span>;
}

const TONES: Record<StatusTone, string> = {
  volt: "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
  heat: "bg-final-soft text-final shadow-[inset_0_0_0_1px_var(--final-line)]",
  grey: "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]",
  cream: "bg-win text-win-ink",
};

/** Is it open? One visual language everywhere (PRODUCT_MODEL §3, question 5). */
export function StatusChip({ status, className, testId = "status-chip" }: { status: DropStatusInfo; className?: string; testId?: string }) {
  const [head, ...rest] = status.label.split(" · ");
  return (
    <span data-testid={testId} data-state={status.state}
      className={clsx("inline-flex h-[30px] shrink-0 items-center gap-[7px] whitespace-nowrap rounded-pill px-3 text-[0.8125rem] font-extrabold leading-4 tracking-[0.02em]", TONES[status.tone], className)}>
      {status.state === "open" || status.state === "final"
        ? <span aria-hidden className={clsx("h-2 w-2 rounded-pill", status.tone === "volt" ? "bg-live" : "bg-current", status.pulse && "animate-live")} /> : null}
      {status.state === "ended" || status.state === "draft" ? <Flag size={14} strokeWidth={2} aria-hidden /> : null}
      {status.state === "made_real" ? <Check size={15} strokeWidth={2.5} aria-hidden /> : null}
      <span><span className="uppercase">{head}</span>{rest.length ? ` · ${rest.join(" · ")}` : ""}</span>
    </span>
  );
}

const past = (state: DropState) => state === "ended" || state === "made_real";

/** What exactly do you make, and what does the winner get? (questions 3 and 4) */
export function Deal({ drop, state, promise, funding = false, className }: {
  drop: Pick<Drop, "type" | "config" | "rules">;
  state: DropState;
  /** Adds "Promised by @owner · Drops doesn't hold or guarantee rewards" under the reward. Real Drops only. */
  promise?: { handle: string } | null;
  /** Adds "Funded by {sponsor}: {what}" under the reward on a sponsored Drop (the Drop page). */
  funding?: boolean;
  className?: string;
}) {
  const { icon: Icon, text } = youMake(drop);
  const sponsor = funding ? sponsorOf(drop.config) : null;
  const rows: { testId: string; k: string; v: string; icon: ReactNode }[] = [
    { testId: "you-make", k: past(state) ? "You made" : "You make", v: text, icon: <Icon size={18} strokeWidth={1.75} aria-hidden /> },
    { testId: "winner-gets", k: past(state) ? "Winner got" : "Winner gets", v: winnerGets(drop), icon: <Gift size={18} strokeWidth={1.75} aria-hidden /> },
  ];
  return (
    <div data-testid="drop-deal" className={clsx("rounded-[16px] bg-art-chip px-3 py-1 shadow-[inset_0_0_0_1px_var(--line)]", className)}>
      {rows.map((r, i) => (
        <div key={r.testId} data-testid={r.testId} className={clsx("flex items-start gap-2.5 py-2", i > 0 && "border-t border-line")}>
          <span className="mt-px shrink-0 text-cream">{r.icon}</span>
          <span className="min-w-0">
            <span className="block text-[0.625rem] font-bold uppercase leading-[13px] tracking-[0.09em] text-ink-2">{r.k}</span>
            <span className="block break-words text-[0.875rem] font-semibold leading-[18px]">{r.v}</span>
            {r.testId === "winner-gets" && sponsor ? (
              <span data-testid="funded-by" className="mt-0.5 block text-[0.75rem] font-medium leading-4 text-ink-2">{fundedLine(sponsor)}</span>
            ) : null}
            {r.testId === "winner-gets" && promise ? (
              <span data-testid="promised-by" className="mt-0.5 block text-[0.75rem] font-medium leading-4 text-ink-2">{promiseLine(promise.handle)}</span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The winner row that takes the countdown's place once a Drop ended. */
export function WinnerRow({ profile, title, sub, href, className }: {
  profile: Pick<ProfileLite, "display_name" | "avatar">;
  title: string;
  sub: string;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <Avatar name={profile.display_name} avatar={profile.avatar} size={40} />
      <span className="min-w-0">
        <span className="block break-words font-display text-[1.125rem] font-black uppercase leading-[19px]">{title}</span>
        <span className="block text-[0.75rem] font-medium leading-4 text-ink-2">{sub}</span>
      </span>
    </>
  );
  const cls = clsx("flex items-center gap-2.5 rounded-[16px] bg-surface px-3 py-2 shadow-[inset_0_0_0_1px_var(--line)]", className);
  return href
    ? <Link href={href} data-testid="winner-row" className={cls}>{body}</Link>
    : <div data-testid="winner-row" className={cls}>{body}</div>;
}

type AskDrop = Pick<Drop, "id" | "type" | "title" | "config" | "rules" | "status" | "phase" | "closes_at" | "closed_at" | "is_live_real" | "winner_entry_id" | "result"> & {
  owner: OwnerProfile;
};

/**
 * The 5 questions in order: who asks, what they need (the headline), what you make, what the
 * winner gets, whether it is open. `now` may be null on first paint (no time left shown).
 * `aside` sits next to the status chip (fans in, a countdown).
 */
export function AskBlock({ drop, now, winnerHandle, heading = "h2", titleTestId, link = true, aside, promise = false, className }: {
  drop: AskDrop;
  now: number | null;
  winnerHandle?: string | null;
  heading?: "h1" | "h2" | "h3";
  /** e.g. "drop-title" on the Drop page (SPEC §11). */
  titleTestId?: string;
  /** Link the owner row to their profile (off inside a card that is itself a link). */
  link?: boolean;
  aside?: ReactNode;
  /** Show "Promised by @owner · Drops doesn't hold rewards" under the reward (Drop pages, big cards). */
  promise?: boolean;
  className?: string;
}) {
  const status = dropStatus(drop, now, { winnerHandle });
  const H = heading;
  return (
    <div data-testid="ask-block" data-state={status.state} className={clsx("flex flex-col", className)}>
      <OwnerRow profile={drop.owner} link={link} verb={past(status.state) ? "asked:" : "asks:"} demo={status.demo} />
      <H data-testid={titleTestId} className="mt-2.5 text-balance break-words font-display text-[2.5rem] leading-[40px]">{drop.title.split(/(„[^”]+”)/).map((p, i) => (i % 2 ? <em key={i} className="italic">{p}</em> : p))}</H>
      <Deal drop={drop} state={status.state} promise={promise && !isDemoConcept(drop) ? { handle: drop.owner.handle } : null} className="mt-3" />
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <StatusChip status={status} />
        {aside}
      </div>
    </div>
  );
}

/** "984 fans in" / "1,173 fans took part". */
export function FansIn({ count, ended, roll = false, className }: { count: number; ended: boolean; /** Roll changed digits in (a live count). */ roll?: boolean; className?: string }) {
  return (
    <span data-testid="fans-in" data-value={count} className={clsx("inline-flex items-center gap-1 text-[0.75rem] font-semibold leading-4 text-ink-2", className)}>
      <Users size={14} strokeWidth={2} aria-hidden />
      <b className="nums font-mono font-bold text-cream">{roll ? <RollingNumber value={count} /> : new Intl.NumberFormat("en-US").format(count)}</b>
      {ended ? (count === 1 ? "fan took part" : "fans took part") : count === 1 ? "fan in" : "fans in"}
    </span>
  );
}

/** "1 Write your line → 2 The room votes → 3 Winner gets …": the current step is Volt, done steps are ticked. */
export function StepsStrip({ drop, state, ownerName, className }: {
  drop: Parameters<typeof howItWorks>[0];
  state: DropState;
  ownerName?: string;
  className?: string;
}) {
  const steps = howItWorks(drop, state, ownerName);
  return (
    <ol data-testid="steps-strip" aria-label="How it works"
      className={clsx("grid grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-1 rounded-[16px] bg-surface p-2.5 shadow-1", className)}>
      {steps.map((s, i) => (
        <li key={i} className="contents">
          {i > 0 ? <ArrowRight size={14} strokeWidth={2} aria-hidden className="self-center text-ink-3" /> : null}
          <div data-step={i + 1} data-now={s.now || undefined} data-done={s.done || undefined} className="flex min-w-0 flex-col gap-1">
            <span className={clsx("flex h-[22px] w-[22px] items-center justify-center rounded-pill font-mono text-[0.75rem] font-bold",
              s.now ? "bg-ink text-paper" : "text-ink shadow-[inset_0_0_0_1.5px_var(--ink-3)]")}>
              {s.done ? <Check size={13} strokeWidth={2.5} aria-label="Done" /> : i + 1}
            </span>
            <p className="break-words text-[0.75rem] font-semibold leading-[15px]">
              {s.title}
              <span className="block font-medium text-ink-2">{s.sub}</span>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The ENDED ribbon across the top-right corner. The parent needs `relative overflow-hidden`. */
export function EndedRibbon({ className }: { className?: string }) {
  return (
    <span aria-hidden data-testid="ended-ribbon"
      className={clsx("pointer-events-none absolute right-[-40px] top-[22px] z-10 w-[170px] rotate-[38deg] bg-ink-2 text-center font-display text-[1.125rem] font-black uppercase leading-[30px] tracking-[0.12em] text-paper", className)}>
      Ended
    </span>
  );
}

const CTA: Record<DropStatusInfo["ctaTone"], string> = {
  volt: "bg-action text-action-ink",
  outline: "bg-transparent text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]",
  cream: "bg-cream text-paper",
};

/** The one main button, in the status's tone. Pass onClick or href. */
export function CtaButton({ status, label, icon, onClick, href, testId, className }: {
  status: DropStatusInfo;
  label?: string;
  icon?: ReactNode;
  onClick?: () => void;
  href?: string;
  testId?: string;
  className?: string;
}) {
  const cls = clsx("flex h-14 w-full items-center justify-center gap-2 rounded-pill font-sans text-[1.0625rem] font-semibold leading-none tracking-[-0.01em]", CTA[status.ctaTone], className);
  const body = <>{label ?? status.cta}{icon}</>;
  return href
    ? <Link href={href} data-testid={testId} className={cls}>{body}</Link>
    : <button type="button" onClick={onClick} data-testid={testId} className={cls}>{body}</button>;
}
