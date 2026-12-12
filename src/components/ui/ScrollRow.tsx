"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";

/**
 * A row that scrolls sideways (chips, filters), with edge arrows for mouse users
 * (DESKTOP_AUDIT row 10). Swap the row's own `<div>` for `<ScrollRow>`: `className` and every
 * other prop (role, aria-label, data-testid) land on the scrolling element, so nothing else
 * changes. The arrows show only on hover-capable fine pointers and only towards the side that
 * still has more; touch screens never see them (they swipe). InputAids adds wheel and drag.
 */
export function ScrollRow({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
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

  const arrow = "absolute top-1/2 z-10 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-pill bg-raised text-ink shadow-2 ring-1 ring-line-2 transition-colors hover:bg-sunken [@media(hover:hover)_and_(pointer:fine)]:flex";
  return (
    <div data-slot="scroll-row" className="relative">
      <div ref={ref} className={className} {...rest}>{children}</div>
      {edges.left ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll left" data-tip="off" onClick={() => page(-1)} className={clsx(arrow, "left-1")}>
          <ChevronLeft size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
      {edges.right ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll right" data-tip="off" onClick={() => page(1)} className={clsx(arrow, "right-1")}>
          <ChevronRight size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
