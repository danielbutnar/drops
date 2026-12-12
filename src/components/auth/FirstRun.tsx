"use client";

import clsx from "clsx";
import { BadgeCheck, Check, Droplet } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/ui/Bits";
import { Stamp } from "@/components/ui/Stamp";
import { useSession } from "@/lib/auth/session";

/**
 * First run (PRODUCT_MODEL §4, POLISH_SPEC C5): a new visitor, signed out, opening the home feed
 * sees three swipeable cards once: who asks, you create and vote, the winner becomes real and
 * you're credited. Skip or Start stores drops.firstRun=done and the feed shows. Never for
 * signed-in people, never over a shared link (only on "/").
 * Content is real seed content (Beach, Please!, Carla's Dreams entries, FC Cometa's made-real
 * chant: real artists and partners are never shown as made real, DESIGN rule 8).
 */
const KEY = "drops.firstRun";
const listeners = new Set<() => void>();

function readDone(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "done"; // storage blocked: never trap anyone in the intro
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function markDone() {
  try {
    window.localStorage.setItem(KEY, "done");
  } catch {
    // ignore: the in-memory listeners still hide it
  }
  listeners.forEach((listener) => listener());
}

const BEACH = { seed: "beachplease", palette: ["#6B2E5A", "#F4F1EA", "#1A0F2E"], mark: true };
const COMETA = { seed: "fccometa", palette: ["#27457E", "#F4F1EA", "#0A1530"], mark: true };

export function FirstRun() {
  const session = useSession();
  const pathname = usePathname();
  const stored = useSyncExternalStore(subscribe, readDone, () => "done");
  const [dismissed, setDismissed] = useState(false);
  const show = !dismissed && stored !== "done" && pathname === "/" && session.status === "signed_out";
  if (!show) return null;
  // A portal to <body>, above the header, the bottom nav and sheets: the shell's own stacking
  // contexts can never paint over it. Only ever rendered on the client (the server snapshot is "done").
  return createPortal(<Cards onDone={() => { markDone(); setDismissed(true); }} />, document.body);
}

/** While the intro shows, everything else on the page is inert and hidden from assistive tech. */
function useInertBackground(dialog: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const own = dialog.current;
    if (!own) return;
    const others = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== own && !el.contains(own) && !el.inert);
    for (const el of others) {
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    }
    return () => {
      for (const el of others) {
        el.inert = false;
        el.removeAttribute("aria-hidden");
      }
    };
  }, [dialog]);
}

/**
 * The card art is drawn at 350×400 and scaled to fit the space left after the words and the
 * buttons: on short phones the art shrinks first, never the controls.
 */
function FitArt({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = box.current;
    const inner = art.current;
    if (!outer || !inner) return;
    const fit = () => {
      const { width, height } = outer.getBoundingClientRect();
      const scale = Math.max(0.1, Math.min(1, width / 350, height / 400));
      inner.style.transform = `translateX(-50%) scale(${scale})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="relative min-h-[132px] w-full shrink basis-[min(400px,calc(100cqw*8/7))] overflow-hidden">
      <div ref={art} className="absolute left-1/2 top-0 h-[400px] w-[350px] origin-top overflow-hidden rounded-[28px]">{children}</div>
    </div>
  );
}

function Cards({ onDone }: { onDone: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  useInertBackground(dialog);
  const [index, setIndex] = useState(0);
  const go = (to: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: to * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const slides: { title: string; body: string; visual: ReactNode }[] = [
    {
      title: "Artists & brands ask",
      body: "A Drop is a challenge from someone you follow: a line, a title, a lineup, a design or a video.",
      visual: <AskVisual />,
    },
    {
      title: "You create and vote",
      body: "Answer with your own entry, remix someone else's, and spend 3 votes on the ones you love.",
      visual: <VoteVisual />,
    },
    {
      title: "The winner becomes real, and you're credited",
      body: "The artist or brand makes it real. Everyone in the chain is named, with their share.",
      visual: <RealVisual />,
    },
  ];
  const last = index === slides.length - 1;

  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="How Drops works" data-testid="first-run"
      className="fixed inset-0 z-[65] flex justify-center bg-paper">
      <div className="flex h-full w-full max-w-app flex-col pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 shrink-0 items-center justify-end px-gutter">
          <button type="button" onClick={onDone} data-testid="first-run-skip" className="-mr-2 flex h-11 items-center px-2 text-[14px] font-semibold text-ink-2">Skip</button>
        </div>
        <div ref={track} onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {slides.map((slide, i) => (
            <section key={slide.title} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} data-testid="first-run-card"
              className="@container flex w-full shrink-0 snap-center flex-col overflow-y-auto px-gutter motion-reduce:transition-opacity">
              <FitArt>{slide.visual}</FitArt>
              <p className="mt-6 shrink-0 text-micro text-ink-2">{i + 1} OF {slides.length}</p>
              <h2 className="mt-2 shrink-0 font-display text-display uppercase [text-wrap:balance]">{slide.title}</h2>
              <p className="mt-3 shrink-0 text-body text-ink-2">{slide.body}</p>
            </section>
          ))}
        </div>
        <div className="flex shrink-0 items-center justify-between px-gutter pt-4">
          <div className="flex items-center gap-1.5" aria-hidden>
            {slides.map((slide, i) => (
              <span key={slide.title} className={clsx("h-2 rounded-pill transition-all duration-[240ms]", i === index ? "w-[22px] bg-ink" : "w-2 bg-line-2")} />
            ))}
          </div>
          {last ? (
            <button type="button" onClick={onDone} data-testid="first-run-start"
              className="flex h-14 items-center rounded-pill bg-action px-8 font-display text-title uppercase text-action-ink">Start</button>
          ) : (
            <button type="button" onClick={() => go(index + 1)} data-testid="first-run-next"
              className="flex h-14 items-center rounded-pill px-7 font-display text-title uppercase text-ink shadow-[inset_0_0_0_2px_var(--ink)]">Next</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Card 1: the owner row and the ask, as on a Drop card. */
function AskVisual() {
  return (
    <div data-type="choice" className="relative flex h-full flex-col justify-end p-5" style={{ background: "radial-gradient(70% 50% at 72% 18%, var(--art-glow) 0%, transparent 70%), linear-gradient(180deg, var(--art-a) 0%, var(--art-b) 100%)" }}>
      <div className="rounded-[20px] bg-art-chip p-4 backdrop-blur-sm">
        <div className="flex items-center gap-2.5">
          <Avatar name="Beach, Please!" avatar={BEACH} size={40} />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-display text-heading uppercase text-cream">Beach, Please! <BadgeCheck size={16} aria-label="Verified" /><span className="rounded-tag px-1.5 py-0.5 text-micro shadow-[inset_0_0_0_1px_rgba(255,255,255,.5)]">Festival</span></p>
            <p className="text-caption text-cream/80">asks:</p>
          </div>
        </div>
        <p className="mt-3 font-display text-display-m uppercase leading-[0.95] text-cream">Pick who closes Sunday on the main stage</p>
      </div>
    </div>
  );
}

const ENTRIES = [
  { line: "Cu degetul pe geam ți-am desenat petale", who: "ioana_mrc", meta: "your line", state: "mine" },
  { line: "Cu mâna ta pe geam desenând petale", who: "ana_botnari", meta: "286 votes", state: "cast" },
  { line: "Cu geamurile jos, prin satele de vale", who: "mihai_sarbu", meta: "225 votes", state: "idle" },
] as const;

/** Card 2: entries with an idle vote disc and a cast one. */
function VoteVisual() {
  return (
    <div data-type="song_title" className="flex h-full flex-col justify-center gap-2.5 p-5" style={{ background: "radial-gradient(70% 50% at 70% 0%, var(--art-glow) 0%, transparent 70%), linear-gradient(180deg, var(--art-a) 0%, var(--art-b) 100%)" }}>
      {ENTRIES.map((entry) => (
        <div key={entry.who} className="flex items-center gap-3 rounded-[16px] bg-art-chip p-3">
          <Avatar name={entry.who} avatar={{ seed: entry.who }} size={36} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[17px] font-black uppercase leading-[1] text-cream">{entry.line}</p>
            <p className="mt-0.5 text-[11px] text-cream/75">@{entry.who} · {entry.meta}</p>
          </div>
          {entry.state === "cast" ? (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-action text-action-ink" aria-label="Voted"><Check size={20} strokeWidth={3} /></span>
          ) : entry.state === "idle" ? (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-action shadow-[inset_0_0_0_2px_var(--action)]" aria-label="Vote"><Droplet size={18} strokeWidth={2} /></span>
          ) : null}
        </div>
      ))}
      <p className="self-end rounded-pill bg-art-chip px-3 py-1.5 text-micro text-cream"><Droplet size={12} className="mr-1 inline" aria-hidden />2 votes left</p>
    </div>
  );
}

/** Card 3: the made-real proof with the credit chain and shares. */
function RealVisual() {
  return (
    <div data-type="line" className="relative flex h-full flex-col justify-end p-5" style={{ background: "radial-gradient(70% 50% at 70% 0%, var(--art-glow) 0%, transparent 70%), linear-gradient(180deg, var(--art-a) 0%, var(--art-b) 100%)" }}>
      <Stamp size={84} className="absolute right-4 top-4 text-win" />
      <div className="rounded-[20px] bg-art-chip p-4">
        <span className="inline-flex items-center gap-1 rounded-pill bg-win px-2.5 py-1 text-micro text-win-ink"><Check size={12} strokeWidth={3} aria-hidden />Made real</span>
        <p className="mt-2 font-display text-display-m uppercase leading-[0.95] text-cream">Peluza Sud nu e mută!</p>
        <p className="mt-1 flex items-center gap-1.5 text-caption text-cream/80"><Avatar name="FC Cometa" avatar={COMETA} size={18} />Sung by 11,000 at minute 22 · FC Cometa</p>
        <ul className="mt-3 flex flex-col gap-2">
          {[["raluca_ilie", "Original", "50%"], ["tudor_pavel", "Winner · remix", "50%"]].map(([who, role, share]) => (
            <li key={who} className="flex items-center gap-2.5">
              <Avatar name={who} avatar={{ seed: who }} size={30} />
              <span className="min-w-0 flex-1"><span className="block text-label text-cream">@{who}</span><span className="block text-micro text-cream/70">{role}</span></span>
              <span className="nums font-mono text-label text-cream">{share}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-caption text-cream/85"><span className="font-hand text-[20px] text-cream">we did that</span> · 1,173 fans shaped it</p>
      </div>
    </div>
  );
}
