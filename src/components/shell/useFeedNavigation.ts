"use client";

import { useEffect, type RefObject } from "react";

/** Keys that must keep their own meaning where they are typed or pressed. */
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], summary';

/** The snap stops of the feed: every card, plus the "loading more" and "all caught up" blocks. */
function stops(scroller: HTMLElement): HTMLElement[] {
  return Array.from(scroller.children).filter((el): el is HTMLElement =>
    el instanceof HTMLElement && getComputedStyle(el).scrollSnapAlign !== "none" && el.getClientRects().length > 0);
}

/** Scrolls the feed one stop up or down from the stop that is in place now. */
function step(scroller: HTMLElement, dir: 1 | -1) {
  const list = stops(scroller);
  if (list.length === 0) return;
  const pad = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const tops = list.map((el) => el.getBoundingClientRect().top - origin - pad);
  let current = 0;
  tops.forEach((top, i) => {
    if (Math.abs(top - scroller.scrollTop) < Math.abs(tops[current] - scroller.scrollTop)) current = i;
  });
  const next = Math.min(list.length - 1, Math.max(0, current + dir));
  if (next === current) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  scroller.scrollTo({ top: tops[next], behavior: reduce ? "auto" : "smooth" });
}

const modalOpen = () => document.querySelector('[aria-modal="true"]') !== null;

/**
 * Desktop feed control (TikTok web): ↓ / J / Space / Page Down for the next card, ↑ / K /
 * Shift+Space / Page Up for the previous one, and one wheel or trackpad gesture moves exactly
 * one card. Touch scrolling is untouched (it never fires these events).
 */
export function useFeedNavigation(scrollerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || modalOpen()) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(TYPING) || (target instanceof HTMLElement && target.isContentEditable)) return;
      let dir: 1 | -1 | 0 = 0;
      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J" || e.key === "PageDown") dir = 1;
      else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K" || e.key === "PageUp") dir = -1;
      else if (e.key === " ") {
        if (target?.closest(PRESSABLE)) return; // Space presses the focused button
        dir = e.shiftKey ? -1 : 1;
      }
      if (dir === 0) return;
      e.preventDefault();
      step(scroller, dir);
    };

    // One gesture = one card. A gesture is a run of wheel events with gaps under 250 ms; trackpad
    // inertia keeps the run going, so it cannot skip cards. After 1.2 s a long run may move again.
    let lastEvent = 0;
    let movedAt = -Infinity;
    let moved = false;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || modalOpen()) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastEvent > 250) moved = false;
      lastEvent = now;
      if (moved && now - movedAt < 1200) return;
      if (Math.abs(e.deltaY) < 4) return;
      moved = true;
      movedAt = now;
      step(scroller, e.deltaY > 0 ? 1 : -1);
    };

    // As on TikTok web, the wheel over the nav, the header or the margins moves the feed too,
    // except over anything that scrolls itself (the nav on a short window, search results).
    const scrollsItself = (from: Element) => {
      for (let el: Element | null = from; el && el.getAttribute("data-slot") !== "app-frame"; el = el.parentElement) {
        const overflow = getComputedStyle(el).overflowY;
        if ((overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight + 1) return true;
      }
      return false;
    };
    const onFrameWheel = (e: WheelEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || scroller.contains(t) || !t.closest('[data-slot="app-frame"]')) return;
      if (t.closest('[role="dialog"]') || scrollsItself(t)) return;
      onWheel(e);
    };

    window.addEventListener("keydown", onKey);
    scroller.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("wheel", onFrameWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      scroller.removeEventListener("wheel", onWheel);
      window.removeEventListener("wheel", onFrameWheel);
    };
  }, [scrollerRef]);
}
