"use client";

import { useLayoutEffect, useRef } from "react";

// Stage type scale (DESIGN §8 /stage: nothing under 28 px; display 96, total 220), shrinking
// with the height so 1280×720 projectors get the same composition. Multi-line Display keeps
// leading >= 1 so Romanian diacritics (Ș Ț Ă Â Î) never collide between lines.
export const T = {
  micro: "text-[28px] leading-none",
  body: "text-[max(28px,3.3vh)] leading-[1.2]",
  title: "text-[max(36px,5.9vh)] leading-[0.95]",
  display: "text-[length:calc(clamp(56px,8.9vh,96px)*var(--fit,1))] leading-[1.02]",
  winner: "text-[length:calc(clamp(60px,9.6vh,104px)*var(--fit,1))] leading-[1.06]",
  total: "text-[length:calc(clamp(140px,20.4vh,220px)*var(--fit,1))] leading-[0.78]",
  hand: "text-[clamp(80px,11vh,120px)] leading-none",
  numeral: "nums font-serif text-[length:calc(clamp(64px,8.9vh,96px)*var(--fit,1))] leading-none",
  stampBox: "size-[calc(min(280px,26vh)*var(--fit,1))]",
  race: "text-[length:max(28px,calc(clamp(34px,4.4vh,48px)*var(--fit,1)))] leading-[1.06]",
  handFit: "text-[length:calc(clamp(80px,11vh,120px)*var(--fit,1))] leading-none",
};

/**
 * Fits a column to the projector: while its content is taller than the column, the big type
 * (title, total, winner: the sizes that use --fit) steps down, to `min` of its size at the least.
 * Runs again when the screen resizes, the content changes (key), or the fonts arrive.
 */
export function useFitColumn(key: string, min = 0.55) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const column = ref.current;
    if (!column) return;
    // Layout heights (offset*), so ripples and rise animations don't count.
    const used = () => {
      const kids = [...column.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null);
      if (kids.length === 0) return 0;
      const last = kids[kids.length - 1];
      return last.offsetTop + last.offsetHeight - kids[0].offsetTop;
    };
    const fit = () => {
      let scale = 1;
      column.style.setProperty("--fit", "1");
      while (used() > column.clientHeight + 1 && scale > min) {
        scale = Math.max(min, Math.round((scale - 0.05) * 100) / 100);
        column.style.setProperty("--fit", String(scale));
      }
    };
    fit();
    let alive = true;
    void document.fonts?.ready.then(() => alive && fit());
    const observer = new ResizeObserver(() => fit());
    observer.observe(column);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [key, min]);
  return ref;
}
