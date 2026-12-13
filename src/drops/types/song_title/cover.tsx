"use client";

/**
 * Procedural cover art, deterministic from the entry's cover params: a saturated gradient with
 * grain (the `art` recipe), one graphic shape, a finish (chrome, fog, confetti, split) and the
 * title set like a record sleeve. CSS/SVG only. The title here is decoration (aria-hidden); every
 * card repeats it as real text.
 */
import clsx from "clsx";
import type { CSSProperties, RefObject } from "react";
import { useId, useLayoutEffect, useMemo, useRef } from "react";
import { hash } from "@/drops/types/shared/text";
import type { Cover } from "./model";

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function sat(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** Palette roles whatever the stored order: the darkest is the base, the most saturated the hue. */
export function roles(palette: string[]): { base: string; hue: string; pop: string } {
  const sorted = [...palette].sort((a, b) => lum(a) - lum(b));
  const base = sorted[0];
  const rest = sorted.slice(1);
  const hue = [...rest].sort((a, b) => sat(b) - sat(a))[0] ?? base;
  const pop = rest.find((c) => c !== hue) ?? hue;
  return { base, hue, pop };
}

export function coverVars(cover: Cover): CSSProperties {
  const { base, hue, pop } = roles(cover.palette);
  return { "--art-a": hue, "--art-b": base, "--art-glow": pop } as CSSProperties;
}

function typeClass(typeStyle: string): string {
  const t = typeStyle.split("+")[0].trim();
  if (t.startsWith("mono")) return "font-mono font-bold uppercase tracking-[-0.04em]";
  if (t.includes("italic") || t === "script" || t === "serif") return "font-sans font-black italic normal-case tracking-[-0.05em]";
  if (t.startsWith("grotesk") || t === "chrome") return "font-sans font-black uppercase tracking-[-0.06em]";
  return "font-display uppercase";
}

function Shape({ kind, base, pop, seed, id }: { kind: string; base: string; pop: string; seed: number; id: string }) {
  const k = kind.split("+")[0].trim();
  switch (k) {
    case "circle":
    case "sun":
      return (
        <g>
          <defs>
            <linearGradient id={`sun${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--cream)" stopOpacity=".95" />
              <stop offset="1" stopColor={pop} />
            </linearGradient>
          </defs>
          <circle cx={56 + (seed % 14)} cy="42" r="27" fill={`url(#sun${id})`} />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="0" y={50 + i * 5.2} width="100" height={1 + i * 0.7} fill={base} opacity=".9" />)}
        </g>
      );
    case "arch":
      return (
        <g>
          {[46, 38, 30, 22, 14].map((r, i) => (
            <path key={r} d={`M${50 - r} 101 A ${r} ${r} 0 0 1 ${50 + r} 101 Z`} fill={i % 2 ? base : i === 4 ? "var(--cream)" : pop} opacity={i % 2 ? 0.85 : 0.95} />
          ))}
        </g>
      );
    case "wave":
      return (
        <g>
          {[0, 1, 2, 3].map((i) => (
            <path key={i} d={`M0 ${62 + i * 9} C 18 ${54 + i * 9}, 32 ${70 + i * 9}, 50 ${62 + i * 9} S 82 ${54 + i * 9}, 100 ${62 + i * 9} V100 H0Z`}
              fill={i % 2 ? base : pop} opacity={0.55 + i * 0.12} />
          ))}
        </g>
      );
    case "ring":
    case "loop":
      return (
        <g>
          <circle cx="50" cy="50" r="40" fill={base} opacity=".85" />
          {[38, 34, 30, 26, 22].map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="var(--cream)" strokeOpacity=".22" strokeWidth=".6" />)}
          <circle cx="50" cy="50" r="15" fill={pop} />
          <circle cx="50" cy="50" r="1.8" fill={base} />
        </g>
      );
    case "grid":
      return (
        <g>
          {Array.from({ length: 24 }, (_, i) => {
            const x = 8 + (i % 6) * 14.4;
            const y = 14 + Math.floor(i / 6) * 17;
            const lit = (seed >> i) & 1;
            return (
              <g key={i}>
                <rect x={x} y={y} width="12.4" height="15" rx="1.6" fill={base} opacity=".9" />
                <rect x={x} y={y + 7.2} width="12.4" height=".6" fill="var(--paper)" opacity=".8" />
                {lit ? <rect x={x + 3} y={y + 3} width="6.4" height="9" rx=".8" fill={pop} opacity=".9" /> : null}
              </g>
            );
          })}
        </g>
      );
    case "line":
      return (
        <g>
          {[18, 26, 34, 42].map((y) => <rect key={y} x="0" y={y} width="100" height=".5" fill="var(--cream)" opacity=".35" />)}
          <rect x="0" y="56" width="100" height="5" fill={pop} />
          {[14, 38, 62, 86].map((x) => <circle key={x} cx={x} cy="58.5" r="4.2" fill="var(--cream)" stroke={base} strokeWidth="1.6" />)}
        </g>
      );
    case "burst":
      return (
        <g transform="translate(50 46)">
          {Array.from({ length: 16 }, (_, i) => (
            <polygon key={i} points="0,0 -4,-70 4,-70" fill={i % 2 ? pop : "var(--cream)"} opacity={i % 2 ? 0.7 : 0.25} transform={`rotate(${i * 22.5})`} />
          ))}
          <circle r="11" fill={pop} />
        </g>
      );
    default:
      return null;
  }
}

function Finish({ style, base, pop, seed }: { style: string; base: string; pop: string; seed: number }) {
  const s = style.toLowerCase();
  return (
    <>
      {s.includes("split") ? <path d="M0 100 L100 30 L100 100 Z" fill={pop} opacity=".55" style={{ mixBlendMode: "multiply" }} /> : null}
      {s.includes("fog") ? (
        <g opacity=".5">
          <ellipse cx="30" cy="70" rx="60" ry="14" fill="var(--cream)" opacity=".35" />
          <ellipse cx="72" cy="82" rx="55" ry="12" fill="var(--cream)" opacity=".3" />
        </g>
      ) : null}
      {s.includes("confetti") ? (
        <g>
          {Array.from({ length: 26 }, (_, i) => {
            const v = hash(`${seed}:${i}`);
            return <rect key={i} x={v % 100} y={(v >>> 8) % 100} width={1.6 + (v % 3)} height={1.2 + ((v >>> 4) % 3)} rx=".4"
              fill={i % 3 === 0 ? "var(--cream)" : i % 3 === 1 ? pop : base} transform={`rotate(${(v >>> 12) % 90} ${v % 100} ${(v >>> 8) % 100})`} />;
          })}
        </g>
      ) : null}
    </>
  );
}

/**
 * The sleeve title breaks only at spaces (Daniel 13 Dec 07:47: "Plecat" set as "PLECA" / "T"):
 * the CSS never splits a word, and this fit shrinks the type until the longest word fits the
 * width and every line fits the height. Sizes are in cqw, so one fit holds at every cover width;
 * it reruns only when the text, the face or the fonts change. Reads first: a title that already
 * fits costs no style write.
 */
function useSleeveFit(ref: RefObject<HTMLSpanElement | null>, words: string, size: number, typeStyle: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.parentElement;
    if (!box) return;
    const fit = () => {
      const w = box.clientWidth;
      if (w === 0 || el.clientWidth === 0) return false;
      if (el.style.fontSize !== `${size}cqw`) el.style.fontSize = `${size}cqw`;
      let s = size;
      for (let i = 0; i < 8; i++) {
        // Height free for the title: the box less its 6cqw padding and the artist line with its 3cqw gap.
        let other = 0.12 * w;
        for (const c of Array.from(box.children)) if (c !== el) other += (c as HTMLElement).offsetHeight + 0.03 * w;
        const over = Math.max(el.scrollWidth / el.clientWidth, el.offsetHeight / Math.max(1, box.clientHeight - other));
        if (over <= 1.005 || s <= 4) break;
        s = Math.max(4, Math.floor((s / over) * 0.97 * 10) / 10);
        el.style.fontSize = `${s}cqw`;
      }
      return true;
    };
    let ro: ResizeObserver | null = null;
    if (!fit()) {
      // Hidden or not laid out yet (a container-query branch): fit once it has a width.
      ro = new ResizeObserver(() => { if (fit()) ro?.disconnect(); });
      ro.observe(box);
    }
    let live = true;
    if (document.fonts && document.fonts.status !== "loaded") void document.fonts.ready.then(() => { if (live) fit(); });
    return () => { live = false; ro?.disconnect(); };
  }, [ref, words, size, typeStyle]);
}

export function CoverArt({ cover, title, artist, className, showText = true }: { cover: Cover; title: string; artist?: string; className?: string; showText?: boolean }) {
  const id = useId().replace(/:/g, "");
  const { base, pop } = roles(cover.palette);
  const seed = useMemo(() => hash(`${title}|${cover.palette.join("")}`), [title, cover.palette]);
  const minimal = /minimal|type-only/.test(cover.style);
  const chrome = cover.style.includes("chrome") || cover.type_style.includes("chrome");
  const words = title.trim() === "" ? "Your title" : title.trim();
  const size = words.length <= 6 ? 26 : words.length <= 11 ? 19 : words.length <= 18 ? 14 : words.length <= 28 ? 11 : 9;
  const layout = seed % 3;
  const titleRef = useRef<HTMLSpanElement>(null);
  useSleeveFit(titleRef, words, size, cover.type_style);
  return (
    <div data-type="song_title" className={clsx("art @container", className)} style={coverVars(cover)}>
      <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        {minimal ? null : <Shape kind={cover.shape} base={base} pop={pop} seed={seed} id={id} />}
        <Finish style={cover.style} base={base} pop={pop} seed={seed} />
      </svg>
      <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: "var(--grain)", backgroundSize: "120px 120px", opacity: Math.min(1, cover.grain * 1.4) }} />
      {showText ? (
        <div aria-hidden className={clsx("absolute inset-0 flex flex-col p-[6cqw]", layout === 0 ? "justify-end" : layout === 1 ? "justify-start" : "justify-center")}>
          {artist ? <span className={clsx("font-mono text-[4.2cqw] uppercase leading-none tracking-[0.12em] text-cream", layout === 1 ? "order-2 mt-[3cqw]" : "mb-[3cqw]")}>{artist}</span> : null}
          <span ref={titleRef} className={clsx("leading-[0.86] text-cream [overflow-wrap:normal] [word-break:keep-all] [hyphens:none] [text-shadow:0_0.4cqw_2.4cqw_var(--paper)]", typeClass(cover.type_style),
            chrome && "bg-[linear-gradient(180deg,var(--cream)_0%,var(--ink-2)_46%,var(--cream)_54%,var(--ink-3)_100%)] bg-clip-text text-transparent [text-shadow:none]",
            layout === 2 && "text-center")}
            style={{ fontSize: `${size}cqw` }}>
            {words}
          </span>
        </div>
      ) : null}
    </div>
  );
}
