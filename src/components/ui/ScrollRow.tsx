"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Children, useCallback, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { useMedia } from "@/components/shell/useMedia";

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
  const frame = useRef(0);
  // Only hover-capable fine pointers ever see the arrows, so touch screens never measure at all.
  const fine = useMedia("(hover: hover) and (pointer: fine)");
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false });

  // Measured in the next animation frame, never inside a React commit: reading scrollWidth there
  // forces a synchronous layout (PERF RC2: 10 of them blocked a phone for 1.2–1.9 s on /insights).
  const measure = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = ref.current;
      if (!el) return;
      const overflow = el.scrollWidth > el.clientWidth + 2;
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setEdges((e) => (e.overflow === overflow && e.left === left && e.right === right ? e : { overflow, left, right }));
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!fine || !el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [fine, measure]);

  // Chips often arrive after the first paint (data loads): re-measure after each render of the row.
  useEffect(() => {
    if (fine) measure();
  });

  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: smooth ? "smooth" : "auto" });
  };

  const arrow = "hidden h-8 w-8 shrink-0 items-center justify-center rounded-pill bg-raised text-ink ring-1 ring-line-2 transition-[background-color,opacity] duration-150 hover:bg-sunken disabled:opacity-30 disabled:hover:bg-raised [@media(hover:hover)_and_(pointer:fine)]:flex";
  return (
    <div data-slot="scroll-row" className={clsx("flex min-w-0 items-center", fine && edges.overflow && "[@media(hover:hover)_and_(pointer:fine)]:gap-2")}>
      {fine && edges.overflow ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll left" data-tip="off" disabled={!edges.left} onClick={() => page(-1)} className={arrow}>
          <ChevronLeft size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
      <div ref={ref} className={clsx("min-w-0 flex-1", className)} {...rest}>{children}</div>
      {fine && edges.overflow ? (
        <button type="button" tabIndex={-1} aria-hidden title="Scroll right" data-tip="off" disabled={!edges.right} onClick={() => page(1)} className={arrow}>
          <ChevronRight size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** Give each card (`<li>`) in a Rail this: its width leaves the next card peeking ~18%. */
export const RAIL_ITEM = "w-(--rail-w) shrink-0 snap-start";
const GAP = 12;
const FADE = 28;
// One nudge per row per visit: a second look at the same shelf is not a surprise.
const nudged = new Set<string>();

/**
 * A row of cards that scrolls sideways (Discover shelves, Wrapped), made to read as one: the next
 * card always peeks at the edge, cards snap, the side that has more fades out, phones get dots (or
 * "3 / 12") under it, mouse and keyboard users get ‹ › under it, and the row nudges left once
 * on its first view (motion-safe). Children are the `<li>`s, each with RAIL_ITEM. How many whole
 * cards show (`--rail-per`) follows the rail's own width, not the viewport: the app is a phone-wide
 * column on a tablet too. 1 below 600 px, 2 below 900, then 3.
 * `chromeClassName` hides the dots where the row stops scrolling (e.g. `lg:hidden` over a grid).
 */
export function Rail({ label, as: List = "ul", className, chromeClassName, testId, children }: {
  label: string; as?: "ul" | "ol"; className?: string; chromeClassName?: string; testId?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement & HTMLOListElement>(null);
  const frame = useRef(0);
  const count = Children.count(children);
  const [s, setS] = useState({ overflow: false, left: false, right: false, at: 0 });

  const measure = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = ref.current;
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      const overflow = max > 2;
      const left = overflow && el.scrollLeft > 2;
      const right = overflow && el.scrollLeft < max - 2;
      const first = el.firstElementChild as HTMLElement | null;
      const step = first ? first.offsetWidth + GAP : 1;
      const at = overflow && !right ? count - 1 : Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / step)));
      setS((p) => (p.overflow === overflow && p.left === left && p.right === right && p.at === at ? p : { overflow, left, right, at }));
    });
  }, [count]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // The first time the row is in view, it nudges left and back: there is more to the right.
    const io = new IntersectionObserver(([hit]) => {
      if (!hit?.isIntersecting) return;
      io.disconnect();
      if (nudged.has(label) || el.scrollLeft > 2 || el.scrollWidth - el.clientWidth < 8) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      nudged.add(label);
      for (const li of Array.from(el.children)) {
        (li as HTMLElement).animate(
          [{ transform: "translateX(0)" }, { transform: "translateX(-44px)", offset: 0.45 }, { transform: "translateX(0)" }],
          { duration: 600, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
        );
      }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [measure, label]);

  const page = (dir: 1 | -1) => {
    const el = ref.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * (first.offsetWidth + GAP), behavior: smooth ? "smooth" : "auto" });
  };

  const style = {
    "--rail-w": `calc((100% + var(--spacing-gutter) - var(--rail-per) * ${GAP}px) / (var(--rail-per) + 0.18))`,
    ...(s.overflow ? { maskImage: `linear-gradient(to right, transparent, #000 ${s.left ? FADE : 0}px, #000 calc(100% - ${s.right ? FADE : 0}px), transparent)` } : null),
  } as CSSProperties;
  const arrow = "flex h-8 w-8 items-center justify-center rounded-pill bg-raised text-ink ring-1 ring-line-2 transition-[background-color,opacity] duration-150 hover:bg-sunken disabled:opacity-30 disabled:hover:bg-raised";
  return (
    <div data-slot="rail" className="@container flex min-w-0 flex-col gap-2">
      <List ref={ref} aria-label={label} data-testid={testId} style={style}
        className={clsx("flex snap-x snap-mandatory scroll-px-gutter gap-3 overflow-x-auto overscroll-x-contain px-gutter pb-1 [--rail-per:1] @[600px]:[--rail-per:2] @[900px]:[--rail-per:3] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {children}
      </List>
      {/* Under the row, never on it (COMMON "Layout integrity"): dots on touch screens, ‹ › for
          mouse and keyboard. The space is kept from the first paint, so the page never jumps. */}
      {count > 1 ? (
        <div className={clsx("flex h-2 items-center justify-center px-gutter [@media(hover:hover)_and_(pointer:fine)]:h-8 [@media(hover:hover)_and_(pointer:fine)]:justify-end", !s.overflow && "invisible", chromeClassName)}>
          <div aria-hidden data-testid="rail-dots" className="flex items-center gap-1.5 [@media(hover:hover)_and_(pointer:fine)]:hidden">
            {count <= 8 ? Array.from({ length: count }, (_, i) => (
              <span key={i} className={clsx("h-1.5 rounded-pill transition-[width,background-color] duration-200", i === s.at ? "w-4 bg-ink" : "w-1.5 bg-line-2")} />
            )) : <span className="text-micro tabular-nums text-ink-2">{s.at + 1} / {count}</span>}
          </div>
          <div className="hidden items-center gap-2 [@media(hover:hover)_and_(pointer:fine)]:flex">
            <button type="button" aria-label={`Previous in ${label}`} data-testid="rail-prev" disabled={!s.left} onClick={() => page(-1)} className={arrow}>
              <ChevronLeft size={18} strokeWidth={2} aria-hidden />
            </button>
            <button type="button" aria-label={`Next in ${label}`} data-testid="rail-next" disabled={!s.right} onClick={() => page(1)} className={arrow}>
              <ChevronRight size={18} strokeWidth={2} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
