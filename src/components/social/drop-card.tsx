"use client";

import clsx from "clsx";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

/**
 * Card-side helpers around the shared clarity pieces (src/drops/clarity.ts and
 * src/drops/components/Clarity.tsx): the ask fitted to whole words by its rendered size
 * (POLISH_SPEC item 2), which the shared AskBlock does not do because it never clamps.
 */
/** [font px, line px, max lines], largest first. */
export type FitStep = readonly [number, number, number];
export const ASK_FIT: readonly FitStep[] = [[38, 36, 3], [32, 30, 3], [26, 26, 4]];
export const ASK_FIT_COMPACT: readonly FitStep[] = [[30, 29, 3], [25, 25, 3], [21, 22, 4]];
export const TILE_FIT: readonly FitStep[] = [[22, 22, 2], [18, 19, 3]];
export const SLOT_FIT: readonly FitStep[] = [[24, 24, 3], [21, 21, 3], [18, 18, 4]];

/**
 * Display faces draw descenders and diacritics past a tight line box; 4 px of bottom padding
 * (taken back by the margin) keeps them inside, so "fits" means the lines fit, not the ink.
 */
const FIT_BOX = { overflow: "hidden", paddingBottom: "4px", marginBottom: "-4px", boxSizing: "border-box" } as const;
export function fitHeight(line: number, lines: number): number {
  return line * lines + 4;
}
export function fitStyle(steps: readonly FitStep[]) {
  const [font, line, lines] = steps[0];
  return { ...FIT_BOX, fontSize: font, lineHeight: `${line}px`, maxHeight: fitHeight(line, lines) };
}

/**
 * Display text never ellipsizes (POLISH_SPEC item 2): the first size whose rendered text fits
 * its lines wins, measured on the real element (fonts loaded, real width), refitted on resize.
 * The server renders the largest step; the layout effect settles it before the first paint.
 */
export function useFit<T extends HTMLElement>(steps: readonly FitStep[], text: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      Object.assign(el.style, FIT_BOX);
      for (const [font, line, lines] of steps) {
        el.style.fontSize = `${font}px`;
        el.style.lineHeight = `${line}px`;
        el.style.maxHeight = `${fitHeight(line, lines)}px`;
        if (el.scrollHeight <= el.clientHeight + 1) return;
      }
    };
    fit();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    ro.observe(el);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [steps, text]);
  return ref;
}

/** Question 2: the ask, as a plain imperative headline in whole words, fitted to its lines. */
export function Ask({ title, href, lang, steps = ASK_FIT, as: Tag = "h2", className }: {
  title: string; href: string; lang?: string; steps?: readonly FitStep[]; as?: "h2" | "h3"; className?: string;
}) {
  const ref = useFit<HTMLHeadingElement>(steps, title);
  return (
    <Tag ref={ref} lang={lang} data-testid="card-ask" className={clsx("font-display uppercase [text-wrap:balance]", className)} style={fitStyle(steps)}>
      <Link href={href} className="pointer-events-auto">{title}</Link>
    </Tag>
  );
}
