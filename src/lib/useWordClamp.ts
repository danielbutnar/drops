"use client";
import { useLayoutEffect, useRef, useState } from "react";

/** Fits `text` (shown as „text”) into min(--lines, the room left in its tile) lines, cutting only at a word
 *  boundary, with the ellipsis inside the closing quote. Measures on a hidden shallow clone.
 *  The picture band can reserve a share of the tile (`--pic-min` on [data-slot=tile-pic], a fraction):
 *  the words then clamp earlier instead of squeezing the picture away. */
export function useWordClamp<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(text);
  useLayoutEffect(() => {
    const el = ref.current;
    const tile = el?.closest<HTMLElement>("[data-testid='entry-tile']");
    const band = el?.parentElement;
    if (!el || !tile || !band) return;
    let alive = true;
    const words = text.trim().split(/\s+/);
    const cut = (n: number) => `${words.slice(0, n).join(" ").replace(/[\s,.;:!?–—-]+$/u, "")}…`;
    const fit = () => {
      if (!alive) return;
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight), pad = parseFloat(cs.paddingTop) || 0;
      const slot = (name: string) => tile.querySelector<HTMLElement>(`[data-slot="${name}"]`)?.offsetHeight ?? 0;
      const pic = tile.querySelector<HTMLElement>('[data-slot="tile-pic"]');
      const picMin = pic ? parseFloat(getComputedStyle(pic).getPropertyValue("--pic-min")) || 0 : 0;
      const room = tile.clientHeight * (1 - picMin) - slot("tile-src") - slot("tile-foot") - (band.offsetHeight - el.offsetHeight) - pad;
      const lines = Math.max(1, Math.min(parseInt(cs.getPropertyValue("--lines"), 10) || 4, Math.floor(room / lh)));
      const probe = el.cloneNode(false) as HTMLElement;
      probe.removeAttribute("data-slot");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;display:block;width:${el.clientWidth}px;height:auto;max-height:none;overflow:visible;-webkit-line-clamp:unset`;
      band.appendChild(probe);
      // half a line of slack: a line box can run a few px past line-height (the quote glyphs, the italic face), and
      // a whole extra line always adds a full line-height, so N lines and N+1 never get confused
      const fits = (t: string) => { probe.textContent = `„${t}”`; return probe.scrollHeight <= lh * (lines + 0.5) + pad; };
      let next = text;
      if (!fits(text)) {
        let lo = 1, hi = words.length - 1, best = 1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (fits(cut(mid))) { best = mid; lo = mid + 1; } else hi = mid - 1; }
        next = cut(best);
      }
      probe.remove();
      setShown(next);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(tile);
    void document.fonts?.ready.then(fit);
    return () => { alive = false; ro.disconnect(); };
  }, [text]);
  return { ref, shown, clamped: shown !== text };
}
