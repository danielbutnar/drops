"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";

/**
 * A row that scrolls sideways (chips, filters, shelves), with arrows for mouse users
 * (DESKTOP_AUDIT row 10). Swap the row's own `<div>` for `<ScrollRow>`: `className` and every
 * other prop (role, aria-label, data-testid) land on the scrolling element, so nothing else
 * changes. The arrows show only on hover-capable fine pointers, and only while the row is wider
 * than its box. They sit in flow beside the row, never on it (COMMON "Layout integrity"): an
 * arrow at an end it cannot scroll further is dimmed, not removed, so the row never jumps.
 * Touch screens never see them (they swipe). InputAids adds wheel and drag.
 */
export function ScrollRow({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const overflow = el.scrollWidth > el.clientWidth + 2;
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setEdges((e) => (e.overflow === overflow && e.left === left && e.right === right ? e : { overflow, left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // Chips often arrive after the first paint (data loads): re-measure when they change.
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: smooth ? "smooth" : "auto" });
  };

  const arrow = "hidden h-8 w-8 shrink-0 items-center justify-center rounded-pill bg-raised text-ink ring-1 ring-line-2 transition-[background-color,opacity] duration-150 hover:bg-sunken disabled:opacity-30 disabled:hover:bg-raised [@media(hover:hover)_and_(pointer:fine)]:flex";
  return (
    <div data-slot="scroll-row" className={clsx("flex min-w-0 items-center", edges.overflow && "[@media(hover:hover)_and_(pointer:fine)]:gap-2")}>
      {edges.overflow ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll left" data-tip="off" disabled={!edges.left} onClick={() => page(-1)} className={arrow}>
          <ChevronLeft size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
      <div ref={ref} className={clsx("min-w-0 flex-1", className)} {...rest}>{children}</div>
      {edges.overflow ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll right" data-tip="off" disabled={!edges.right} onClick={() => page(1)} className={arrow}>
          <ChevronRight size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
