"use client";

/**
 * The fan's poster, in one of three Gallery Night prints (Night: the lineup's deep teal; Paper: a
 * riso on bone; Dusk: the festival's plum-rose dusk). It names only the pick and the owner's own
 * facts (festival, place, dates, day, stage, time): no rival bill, nothing invented. On a demo
 * concept it carries "Fans' vote · not a booking" at every size. A size container: every measure is
 * in cqmin, so it fills a tile, the sheet preview or a page.
 */
import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { STAMP_ZONE } from "@/drops/types/shared/ui";
import { PRINT_INKS, printOf, slotParts, type LineupConfig, type Poster } from "./model";

/** The print's fixed inks; the entry's stored palette is ignored (old neon seeds can never show). */
export function inks(poster: Poster) {
  const print = printOf(poster.style);
  const k = PRINT_INKS[print];
  return { print, bg: k.bg1, ink: k.ink, accent: k.accent };
}

function typeClass(type: string): string {
  if (type.startsWith("serif") || type.startsWith("script")) return "font-serif normal-case tracking-[-0.01em]";
  if (type.startsWith("mono")) return "font-[family-name:var(--font-jetbrains-mono)] font-bold uppercase tracking-[-0.02em]";
  return "font-sans font-extrabold uppercase tracking-[-0.04em]";
}

const fs = (cqmin: number, min = 11): CSSProperties => ({ fontSize: `max(${min}px, ${cqmin}cqmin)` });

function Backdrop({ print }: { print: ReturnType<typeof printOf> }) {
  const k = PRINT_INKS[print];
  if (print === "paper") {
    return (
      <>
        <div className="absolute inset-0" style={{ background: k.bg1 }} />
        <div className="absolute -right-[16%] -top-[12%] aspect-square w-[70%] rounded-full mix-blend-multiply" style={{ background: "#1F5C58", opacity: 0.9 }} />
        <div className="absolute -bottom-[14%] -left-[12%] aspect-square w-[58%] rounded-full mix-blend-multiply" style={{ background: "#B9A79A", opacity: 0.35 }} />
      </>
    );
  }
  if (print === "dusk") {
    return (
      <>
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${k.bg1}, ${k.bg2} 60%, ${k.bg3})` }} />
        <div className="absolute bottom-[8%] left-1/2 aspect-square w-[46%] -translate-x-1/2 rounded-full" style={{ background: "#F4F1EA", opacity: 0.14 }} />
      </>
    );
  }
  return (
    <>
      <div className="absolute inset-0" style={{ background: `linear-gradient(160deg, ${k.bg1}, ${k.bg2})` }} />
      <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "var(--art-motif)", backgroundSize: "62% auto", backgroundRepeat: "no-repeat", backgroundPosition: "110% 12%" }} />
    </>
  );
}

function Ink({ children, style, ink, className }: { children: ReactNode; style?: CSSProperties; ink: string; className?: string }) {
  return <span className={clsx("relative", className)} style={{ ...style, color: ink }}>{children}</span>;
}

export function PosterArt({ config, poster, artist, author, demo, className, compact, stamped }: {
  config: LineupConfig; poster: Poster; artist: string; author?: string | null; demo?: boolean; className?: string; compact?: boolean;
  /** The host's MADE REAL stamp sits on the top-right corner: the festival header stays clear of it. */
  stamped?: boolean;
}) {
  const { print, ink, accent } = inks(poster);
  const t = typeClass(poster.type);
  const head = artist.trim() || "Your pick";
  const headSize = Math.min(17, 92 / Math.max(4.5, head.length * 0.56));
  const { day, date, time, label } = slotParts(config.slot);
  const textProps = { ink };
  return (
    <div data-type="lineup" data-print={print} className={clsx("relative isolate overflow-hidden [container-type:size]", className)}>
      <Backdrop print={print} />
      <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: "var(--grain)", backgroundSize: "120px 120px", opacity: 0.35 }} />
      <div className="relative flex h-full flex-col items-center gap-[2.2cqmin] p-[6cqmin] text-center">
        <div className={clsx("flex w-full flex-col gap-[0.8cqmin]", stamped && STAMP_ZONE)}>
          <Ink {...textProps} className="font-serif leading-[0.95]" style={fs(compact ? 9.5 : 8, 14)}>{config.festival || "The festival"}</Ink>
          {config.location || config.dates ? (
            <Ink {...textProps} className="font-sans font-semibold uppercase leading-tight tracking-[0.08em] opacity-80 @max-[220px]:hidden" style={fs(2.6)}>
              {[config.location, config.dates].filter(Boolean).join(" · ")}
            </Ink>
          ) : null}
        </div>
        {poster.headline ? (
          <Ink {...textProps} className={clsx(t, "max-w-full break-words leading-[0.98] @max-[220px]:hidden")} style={fs(5.2, 12)}>{poster.headline}</Ink>
        ) : null}
        <div className="mt-auto flex w-full flex-col items-center gap-[1.4cqmin]">
          <Ink {...textProps} className="font-sans font-semibold uppercase leading-none tracking-[0.14em] @max-[220px]:hidden" style={{ ...fs(2.8), color: accent }}>
            {[day, config.stage].filter(Boolean).join(" · ") || "Headliner"}
          </Ink>
          <Ink {...textProps} className={clsx(t, "max-w-full break-words leading-[0.9]")} style={{ fontSize: `${compact ? headSize * 1.25 : headSize}cqmin` }}>{head}</Ink>
          {time ? <Ink {...textProps} className="nums font-[family-name:var(--font-jetbrains-mono)] leading-none tracking-[0.04em] @max-[220px]:hidden" style={fs(3)}>{time}</Ink> : null}
          {date || label ? (
            <Ink {...textProps} className="font-sans font-semibold uppercase leading-tight tracking-[0.08em] opacity-80 @max-[220px]:hidden" style={fs(2.6)}>
              {[date, label].filter(Boolean).join(" · ")}
            </Ink>
          ) : null}
        </div>
        {/* On a demo concept the fans'-vote mark stays at every size, thumbnails included: with a real
            festival's name on it, a poster must never pass for its billing. */}
        <div className={clsx("mt-auto flex w-full items-end justify-between gap-2", !demo && "@max-[220px]:hidden")}>
          <span data-testid={demo ? "lineup-vote-mark" : undefined} className="border-[0.4cqmin] px-[1.4cqmin] py-[0.6cqmin] font-sans font-bold uppercase leading-none tracking-[0.04em] @max-[220px]:hidden" style={{ ...fs(3), borderColor: ink, color: ink }}>{demo ? "Fans' vote · not a booking" : "Picked by the fans"}</span>
          {demo ? <span data-testid="lineup-vote-mark" className="hidden border-[0.4cqmin] px-[1.4cqmin] py-[0.6cqmin] font-sans font-bold uppercase leading-none @max-[220px]:inline-block" style={{ ...fs(3.2, 10), borderColor: ink, color: ink }}>Fans&rsquo; vote</span> : null}
          <span className="flex flex-col items-end gap-[0.6cqmin] @max-[220px]:hidden">
            {author ? <span className="font-[family-name:var(--font-jetbrains-mono)] leading-none" style={{ ...fs(2.6), color: ink }}>@{author}</span> : null}
          </span>
        </div>
      </div>
    </div>
  );
}
