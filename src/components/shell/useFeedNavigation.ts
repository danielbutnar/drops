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

/** The app's --ease-drop curve, cubic-bezier(0.2, 0.8, 0.2, 1): the motion every sheet and card uses. */
function easeDrop(x: number): number {
  const [x1, y1, x2, y2] = [0.2, 0.8, 0.2, 1];
  const bez = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const dx = bez(t, x1, x2) - x;
    const d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
    if (Math.abs(dx) < 1e-4 || d === 0) break;
    t = Math.min(1, Math.max(0, t - dx / d));
  }
  return bez(t, y1, y2);
}

/** A glide in flight per feed: where it is going, so a second key press counts from there. */
const glides = new WeakMap<HTMLElement, { to: number; raf: number }>();

/**
 * Moves the feed to `to` on the --ease-drop curve (a card settles the way a sheet does), with snap
 * off while it moves so the browser does not re-snap every frame. Reduced motion: a jump.
 */
function glide(scroller: HTMLElement, to: number) {
  const running = glides.get(scroller);
  if (running) cancelAnimationFrame(running.raf);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    glides.delete(scroller);
    scroller.style.scrollSnapType = "";
    scroller.scrollTo({ top: to, behavior: "auto" });
    return;
  }
  const from = scroller.scrollTop;
  const dist = to - from;
  const duration = Math.min(640, 420 + Math.abs(dist) * 0.1);
  const start = performance.now();
  scroller.style.scrollSnapType = "none";
  const frame = (now: number) => {
    const p = Math.min(1, (now - start) / duration);
    scroller.scrollTop = from + dist * easeDrop(p);
    if (p < 1) {
      glides.set(scroller, { to, raf: requestAnimationFrame(frame) });
    } else {
      glides.delete(scroller);
      scroller.style.scrollSnapType = "";
    }
  };
  glides.set(scroller, { to, raf: requestAnimationFrame(frame) });
}

/** Scrolls the feed one stop up or down from the stop that is in place (or on its way) now. */
export function stepFeed(scroller: HTMLElement, dir: 1 | -1) {
  const list = stops(scroller);
  if (list.length === 0) return;
  const pad = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const tops = list.map((el) => el.getBoundingClientRect().top - origin - pad);
  const at = glides.get(scroller)?.to ?? scroller.scrollTop;
  let current = 0;
  tops.forEach((top, i) => {
    if (Math.abs(top - at) < Math.abs(tops[current] - at)) current = i;
  });
  const next = Math.min(list.length - 1, Math.max(0, current + dir));
  if (next === current) return;
  // Tell the feed which card is coming now, so the desktop context column changes with the card,
  // not after it lands (Daniel 13 Dec 09:24: "left and right don't load at the same time").
  scroller.dispatchEvent(new CustomEvent("feed:target", { detail: list[next] }));
  glide(scroller, Math.min(tops[next], scroller.scrollHeight - scroller.clientHeight));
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
      stepFeed(scroller, dir);
    };

    // One gesture = one card. A gesture is a run of wheel events with gaps under 250 ms, however long
    // it lasts: a trackpad flick's inertia keeps sending events for 2-3 s, and the old "after 1.2 s
    // a long run may move again" moved a second and third card on its own (Daniel 13 Dec 08:56,
    // "the feed spins out of control and starts automatically skipping"). A new gesture needs the
    // wheel to rest first; it counts from the card already gliding in (stepFeed), never skips one.
    // Windows precision touchpads pause between the finger part and the inertia part of one flick, so the
    // quiet gap is 350 ms and a card that just moved holds for 700 ms (Daniel 09:24: one flick, 3-4 cards).
    let lastEvent = -Infinity;
    let movedAt = -Infinity;
    let moved = false;
    const onWheel = (e: WheelEvent) => {
      // Only a clearly sideways swipe is left alone. A touchpad swipe often starts with a 0/0 event: letting
      // that one through handed the whole swipe to the browser's own momentum scroll, which snapped 3-4
      // cards ahead while the context column waited (Daniel 13 Dec 09:28, precision touchpad).
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || modalOpen()) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastEvent > 350 && now - movedAt > 700) moved = false;
      lastEvent = now;
      if (moved || Math.abs(e.deltaY) < 4) return;
      moved = true;
      movedAt = now;
      stepFeed(scroller, e.deltaY > 0 ? 1 : -1);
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

    // On a laptop or desktop with no touchscreen the feed never scrolls natively: every move is one glide from
    // here, so a touchpad's momentum can't run past cards. Touch screens keep native scrolling.
    const lockNative = window.matchMedia("(pointer: fine)").matches && navigator.maxTouchPoints === 0;
    if (lockNative) scroller.style.overflowY = "hidden";

    window.addEventListener("keydown", onKey);
    scroller.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("wheel", onFrameWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      scroller.removeEventListener("wheel", onWheel);
      window.removeEventListener("wheel", onFrameWheel);
      if (lockNative) scroller.style.overflowY = "";
      const running = glides.get(scroller);
      if (running) cancelAnimationFrame(running.raf);
      glides.delete(scroller);
    };
  }, [scrollerRef]);
}
