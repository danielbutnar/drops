"use client";

import { useEffect } from "react";

/**
 * Mouse and keyboard aids for every screen, mounted once in Providers (DESKTOP_AUDIT rows 10,
 * 23 and 33). Behaviour only: no markup and no styles, and touch screens see no difference.
 *
 * - Sideways rows (chips, shelves, composer options): a vertical wheel scrolls the row under the
 *   pointer while it can still move that way, and a mouse drag scrolls it (a drag never clicks).
 * - Icon-only buttons and links: hovering shows their accessible name as a native tooltip.
 * - Radio groups built from buttons (role="radiogroup" > role="radio"): one Tab stop (the
 *   checked radio) and the arrow keys, Home and End move and select, as in the WAI-ARIA pattern.
 */
export function InputAids() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");

    // ── Sideways rows ────────────────────────────────────────────────────────
    /** The nearest ancestor that scrolls sideways, unless a vertical scroller comes first. */
    const sidewaysRow = (start: EventTarget | null): HTMLElement | null => {
      for (let el = start instanceof Element ? start : null; el && el !== document.body; el = el.parentElement) {
        if (!(el instanceof HTMLElement)) continue;
        const cs = getComputedStyle(el);
        const scrollsY = (cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
        if (scrollsY) return null;
        if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) return el;
      }
      return null;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || e.deltaY === 0) return;
      const row = sidewaysRow(e.target);
      if (!row) return;
      const max = row.scrollWidth - row.clientWidth;
      const canMove = e.deltaY > 0 ? row.scrollLeft < max - 1 : row.scrollLeft > 1;
      if (!canMove) return; // at the end: let the page scroll on
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * row.clientWidth : e.deltaY;
      row.scrollBy({ left: px });
    };

    let drag: { row: HTMLElement; x: number; left: number; moved: boolean; snap: string; id: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true'], [role='slider']")) return;
      const row = sidewaysRow(e.target);
      if (!row) return;
      drag = { row, x: e.clientX, left: row.scrollLeft, moved: false, snap: row.style.scrollSnapType, id: e.pointerId };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        drag.row.style.scrollSnapType = "none"; // snapping fights a drag; it settles on release
        document.documentElement.style.cursor = "grabbing";
        document.documentElement.style.userSelect = "none";
      }
      drag.row.scrollLeft = drag.left - dx;
    };
    const endDrag = () => {
      if (!drag) return;
      const { row, moved, snap } = drag;
      drag = null;
      if (!moved) return;
      row.style.scrollSnapType = snap;
      document.documentElement.style.cursor = "";
      document.documentElement.style.userSelect = "";
      // The click that ends a drag is not a tap on whatever sits under the pointer.
      const swallow = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };

    // ── Tooltips on icon-only controls ───────────────────────────────────────
    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !(e.target instanceof Element)) return;
      const el = e.target.closest<HTMLElement>("button[aria-label], a[aria-label], [role='button'][aria-label], [role='radio'][aria-label], [role='tab'][aria-label]");
      if (!el || el.hasAttribute("title") || el.dataset.tip === "off") return;
      if ((el.textContent ?? "").trim() !== "") return; // a visible label says it already
      el.title = el.getAttribute("aria-label") ?? "";
    };

    // ── Radio groups ─────────────────────────────────────────────────────────
    const radiosOf = (group: Element) =>
      [...group.querySelectorAll<HTMLElement>("[role='radio']")].filter((r) => r.closest("[role='radiogroup']") === group);
    const usable = (r: HTMLElement) => !r.hasAttribute("disabled") && r.getAttribute("aria-disabled") !== "true";

    const syncRoving = () => {
      for (const group of document.querySelectorAll("[role='radiogroup']")) {
        const radios = radiosOf(group).filter(usable);
        if (radios.length < 2) continue;
        const stop = radios.find((r) => r.getAttribute("aria-checked") === "true") ?? radios[0];
        for (const r of radios) {
          const want = r === stop ? 0 : -1;
          if (r.tabIndex !== want) r.tabIndex = want;
        }
      }
    };
    let frame = 0;
    const scheduleSync = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; syncRoving(); });
    };
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-checked"] });
    scheduleSync();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return;
      const radio = e.target.closest<HTMLElement>("[role='radio']");
      const group = radio?.closest("[role='radiogroup']");
      if (!radio || !group) return;
      const radios = radiosOf(group).filter(usable);
      const i = radios.indexOf(radio);
      if (i < 0) return;
      let next: number;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % radios.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + radios.length) % radios.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = radios.length - 1;
      else return;
      e.preventDefault();
      e.stopPropagation(); // the feed's arrow keys must not move the page too
      const to = radios[next];
      to.focus();
      to.scrollIntoView({ block: "nearest", inline: "nearest" });
      to.click(); // selection follows focus
    };

    const addMouse = () => {
      window.addEventListener("wheel", onWheel, { passive: false });
      window.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("pointermove", onPointerMove, true);
      window.addEventListener("pointerup", endDrag, true);
      window.addEventListener("pointercancel", endDrag, true);
      window.addEventListener("pointerover", onPointerOver, true);
    };
    const removeMouse = () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", endDrag, true);
      window.removeEventListener("pointercancel", endDrag, true);
      window.removeEventListener("pointerover", onPointerOver, true);
    };
    const onFineChange = () => { removeMouse(); if (fine.matches) addMouse(); };
    if (fine.matches) addMouse();
    fine.addEventListener("change", onFineChange);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      removeMouse();
      fine.removeEventListener("change", onFineChange);
      window.removeEventListener("keydown", onKeyDown, true);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
