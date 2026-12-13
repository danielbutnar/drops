"use client";

/**
 * The festival poster: an original Instafest-like line-up card, deterministic from the entry's
 * poster params. Five print styles (sunset gradient, riso, brutalist, chrome Y2K, halftone), the
 * fan's headline, the picked act as headliner and the rest of the pool in shrinking rows.
 * A size container: every measure is in cqmin, so it fills a tile, the sheet preview or a page.
 */
import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { hash } from "@/drops/types/shared/text";
import { STAMP_ZONE } from "@/drops/types/shared/ui";
import { styleKey, supportingActs, type LineupConfig, type Poster } from "./model";

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
function sat(hex: string): number {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
}
const CREAM = "#F6F6F1";
const NIGHT = "#0A0A0A";

/** Background, ink (best contrast) and accent (most saturated other colour) for a style. */
export function inks(poster: Poster) {
  const style = styleKey(poster.style);
  const pal = poster.palette;
  const byLum = [...pal].sort((a, b) => lum(a) - lum(b));
  const bg = style === "riso" ? byLum[byLum.length - 1] : style === "chrome-y2k" ? byLum[0] : style === "sunset-gradient" ? byLum[0] : pal[0];
  const others = pal.filter((c) => c !== bg);
  const ink = [...others, CREAM, NIGHT].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];
  const accent = [...others].sort((a, b) => sat(b) - sat(a))[0] ?? ink;
  return { style, bg, ink, accent, byLum };
}

function typeClass(type: string): string {
  if (type.startsWith("mono")) return "font-mono font-bold uppercase tracking-[-0.04em]";
  if (type.startsWith("serif") || type.startsWith("script")) return "font-sans font-black italic tracking-[-0.04em]";
  if (type.startsWith("grotesk")) return "font-sans font-black uppercase tracking-[-0.06em]";
  return "font-display uppercase";
}

const fs = (cqmin: number, min = 11): CSSProperties => ({ fontSize: `max(${min}px, ${cqmin}cqmin)` });

function Backdrop({ style, bg, ink, accent, byLum, seed }: ReturnType<typeof inks> & { seed: number }) {
  switch (style) {
    case "sunset-gradient": {
      const sun = byLum[byLum.length - 1];
      return (
        <>
          <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${byLum[0]} 0%, ${byLum[1] ?? accent} 58%, ${sun} 100%)` }} />
          <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[62%] w-full" viewBox="0 0 100 62" preserveAspectRatio="xMidYMax slice">
            <circle cx="50" cy="44" r="26" fill={sun} opacity=".92" />
            {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x="0" y={36 + i * 3.2} width="100" height={0.5 + i * 0.45} fill={byLum[1] ?? accent} />)}
            <rect x="0" y="52" width="100" height="10" fill={byLum[0]} opacity=".85" />
            {[0, 1, 2].map((i) => <rect key={i} x={20 + i * 9 - (seed % 7)} y={54 + i * 2.6} width={60 - i * 14} height=".5" fill={sun} opacity=".5" />)}
          </svg>
        </>
      );
    }
    case "riso":
      return (
        <>
          <div className="absolute inset-0" style={{ background: bg }} />
          <div className="absolute -right-[18%] -top-[12%] aspect-square w-[78%] rounded-full mix-blend-multiply" style={{ background: accent, opacity: 0.85 }} />
          <div className="absolute -bottom-[8%] -left-[10%] h-[46%] w-[70%] rotate-[-8deg] mix-blend-multiply" style={{ background: ink, opacity: 0.22 }} />
          <div className="absolute bottom-[18%] right-[6%] aspect-square w-[24%] rounded-full mix-blend-multiply" style={{ background: ink, opacity: 0.35 }} />
        </>
      );
    case "brutalist":
      return (
        <>
          <div className="absolute inset-0" style={{ background: bg }} />
          <div className="absolute inset-0 opacity-[0.14]" style={{ backgroundImage: `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`, backgroundSize: "12.5cqw 12.5cqw" }} />
          <div className="absolute inset-x-0 top-[46%] h-[19%]" style={{ background: accent }} />
        </>
      );
    case "chrome-y2k":
      return (
        <>
          <div className="absolute inset-0" style={{ background: `radial-gradient(120% 70% at 50% 42%, ${accent} 0%, ${bg} 62%)` }} />
          <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
            <ellipse cx="50" cy="46" rx="44" ry="14" fill="none" stroke={CREAM} strokeOpacity=".35" strokeWidth=".4" transform="rotate(-12 50 46)" />
            {Array.from({ length: 7 }, (_, i) => {
              const v = hash(`${seed}:${i}`);
              const x = 6 + (v % 88);
              const y = 6 + ((v >>> 7) % 88);
              const r = 1.6 + ((v >>> 3) % 3);
              return <path key={i} d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`} fill={CREAM} opacity=".85" />;
            })}
          </svg>
        </>
      );
    default:
      return (
        <>
          <div className="absolute inset-0" style={{ background: bg }} />
          <div className="absolute inset-0" style={{
            backgroundImage: `radial-gradient(circle, ${accent} 0 34%, transparent 36%)`, backgroundSize: "max(6px, 2.6cqmin) max(6px, 2.6cqmin)",
            maskImage: "radial-gradient(70% 60% at 70% 30%, #000 0%, transparent 100%)", WebkitMaskImage: "radial-gradient(70% 60% at 70% 30%, #000 0%, transparent 100%)",
          }} />
          <div className="absolute -bottom-[14%] -left-[14%] aspect-square w-[64%] rounded-full" style={{ background: accent, opacity: 0.9 }} />
        </>
      );
  }
}

function Ink({ children, style, ink, accent, riso, chrome, className }: { children: ReactNode; style?: CSSProperties; ink: string; accent: string; riso: boolean; chrome: boolean; className?: string }) {
  if (chrome) {
    return (
      <span className={clsx("bg-clip-text text-transparent", className)}
        style={{ ...style, backgroundImage: `linear-gradient(180deg, ${CREAM} 0%, #9A9AA6 46%, ${CREAM} 52%, #6E6E7A 100%)`, filter: `drop-shadow(0 0.4cqmin 0 ${accent})` }}>
        {children}
      </span>
    );
  }
  return (
    <span className={clsx("relative", className)} style={{ ...style, color: ink, textShadow: riso ? `0.5cqmin 0.4cqmin 0 ${accent}` : undefined }}>
      {children}
    </span>
  );
}

export function PosterArt({ config, poster, artist, author, demo, className, compact, stamped }: {
  config: LineupConfig; poster: Poster; artist: string; author?: string | null; demo?: boolean; className?: string; compact?: boolean;
  /** The host's MADE REAL stamp sits on the top-right corner: the festival header stays clear of it. */
  stamped?: boolean;
}) {
  const set = inks(poster);
  const { style, ink, accent } = set;
  const seed = hash(`${artist}|${poster.palette.join("")}|${poster.headline}`);
  const riso = style === "riso";
  const chrome = style === "chrome-y2k" || poster.type.startsWith("chrome");
  const left = style === "brutalist";
  const t = typeClass(poster.type);
  const head = artist.trim() || "Your pick";
  const headSize = Math.min(17, 92 / Math.max(4.5, head.length * 0.56));
  const acts = supportingActs(config, artist, 10);
  const rows = [acts.slice(0, 3), acts.slice(3, 6), acts.slice(6, 10)].filter((r) => r.length > 0);
  const day = (config.slot.match(/^[A-Za-zăâîșțĂÂÎȘȚ]+/)?.[0] ?? "").toUpperCase();
  const time = config.slot.match(/\d{1,2}[:.]\d{2}\s*[–-]\s*\d{1,2}[:.]\d{2}/)?.[0];
  const textProps = { ink, accent, riso, chrome: false };
  return (
    <div data-type="lineup" className={clsx("relative isolate overflow-hidden [container-type:size]", className)}>
      <Backdrop {...set} seed={seed} />
      <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: "var(--grain)", backgroundSize: "120px 120px", opacity: riso || style === "halftone" ? 0.9 : 0.55 }} />
      <div className={clsx("relative flex h-full flex-col gap-[2.2cqmin] p-[6cqmin]", left ? "items-start text-left" : "items-center text-center")}>
        <div className={clsx("flex w-full flex-col gap-[0.6cqmin]", left && "border-b-[0.9cqmin] pb-[1.6cqmin]", stamped && STAMP_ZONE)} style={{ borderColor: ink }}>
          <Ink {...textProps} className="font-display uppercase leading-[0.9]" style={fs(compact ? 9 : 7.2, 13)}>{config.festival || "The festival"}</Ink>
          {config.location || config.dates ? (
            <Ink {...textProps} riso={false} className="font-mono uppercase leading-tight tracking-[0.06em] @max-[220px]:hidden" style={fs(2.7)}>
              {[config.location, config.dates].filter(Boolean).join(" · ")}
            </Ink>
          ) : null}
        </div>
        {poster.headline ? (
          <Ink {...textProps} className={clsx(t, "leading-[0.95] @max-[220px]:hidden")} style={fs(5.2, 12)}>{poster.headline}</Ink>
        ) : null}
        <div className="mt-auto flex w-full flex-col gap-[1.4cqmin]" style={{ alignItems: left ? "flex-start" : "center" }}>
          <Ink {...textProps} riso={false} className="font-mono uppercase leading-none tracking-[0.14em] @max-[220px]:hidden" style={fs(2.8)}>
            {[day, config.stage].filter(Boolean).join(" · ") || "Headliner"}
          </Ink>
          <Ink {...textProps} chrome={chrome} className={clsx(t, "max-w-full break-words leading-[0.86]")} style={{ fontSize: `${compact ? headSize * 1.25 : headSize}cqmin` }}>{head}</Ink>
          {time ? <Ink {...textProps} riso={false} className="font-mono leading-none tracking-[0.08em] @max-[220px]:hidden" style={fs(3)}>{time}</Ink> : null}
        </div>
        <div className="flex w-full flex-col gap-[1cqmin] @max-[220px]:hidden" style={{ alignItems: left ? "flex-start" : "center" }}>
          {rows.map((row, i) => (
            <Ink key={i} {...textProps} riso={false} className={clsx(i === 0 ? "font-display uppercase" : t, "leading-[1.05]")} style={fs([5, 3.9, 3.2][i])}>
              {row.join("  •  ")}
            </Ink>
          ))}
        </div>
        {/* On a demo concept the fans'-vote mark stays at every size, thumbnails included: with a real
            festival's name on it, a poster must never pass for its billing. */}
        <div className={clsx("mt-auto flex w-full items-end justify-between gap-2", !demo && "@max-[220px]:hidden")}>
          <span data-testid={demo ? "lineup-vote-mark" : undefined} className="border-[0.4cqmin] px-[1.4cqmin] py-[0.6cqmin] font-display uppercase leading-none @max-[220px]:hidden" style={{ ...fs(3.2), borderColor: ink, color: ink }}>{demo ? "Fans' vote · not a booking" : "Picked by the fans"}</span>
          {demo ? <span data-testid="lineup-vote-mark" className="hidden border-[0.4cqmin] px-[1.4cqmin] py-[0.6cqmin] font-display uppercase leading-none @max-[220px]:inline-block" style={{ ...fs(3.2, 10), borderColor: ink, color: ink }}>Fans&rsquo; vote</span> : null}
          <span className="flex flex-col items-end gap-[0.6cqmin] @max-[220px]:hidden">
            {author ? <span className="font-mono leading-none" style={{ ...fs(2.6), color: ink }}>@{author}</span> : null}
          </span>
        </div>
      </div>
    </div>
  );
}
