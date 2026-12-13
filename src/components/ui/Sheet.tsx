"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

// The last element that had focus. An opener that disables itself while it works (Enter → join
// sheet) drops focus to <body> before the dialog mounts; the dialog then gives focus back here.
let lastFocused: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    if (e.target instanceof HTMLElement && e.target !== document.body && !e.target.closest('[aria-modal="true"]')) lastFocused = e.target;
  }, true);
}

// Open dialogs, newest last. Every dialog listens on document, so a sheet stacked over another
// (the join sheet over the create sheet, a confirm over a sheet) must check it is the top one:
// Escape closes only the top dialog, and only the top dialog traps Tab.
const openDialogs: HTMLElement[] = [];
export function trackDialog(el: HTMLElement): () => void {
  openDialogs.push(el);
  return () => {
    const i = openDialogs.lastIndexOf(el);
    if (i >= 0) openDialogs.splice(i, 1);
  };
}
export const isTopDialog = (el: HTMLElement) => openDialogs[openDialogs.length - 1] === el;

/**
 * Keeps Tab inside `ref` while it is mounted, moves focus into it (unless a child already took it
 * with autoFocus) and gives focus back to where it was on close. Escape calls `onEscape`.
 */
export function useDialogFocus(ref: React.RefObject<HTMLElement | null>, onEscape: () => void) {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    const root = ref.current;
    const active = document.activeElement;
    // If a child already took focus (autoFocus), or the opener dropped it, use the last element
    // focused outside any dialog.
    const previous = active instanceof HTMLElement && active !== document.body && !root?.contains(active) ? active : lastFocused;
    if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    const untrack = root ? trackDialog(root) : () => {};
    const onKey = (e: KeyboardEvent) => {
      if (root && !isTopDialog(root)) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== "Tab" || !root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      untrack();
      // After the close re-renders (an opener may still be disabled for a frame).
      if (previous?.isConnected) requestAnimationFrame(() => { if (previous.isConnected) previous.focus({ preventScroll: true }); });
    };
  }, [ref]);
}

/**
 * Bottom sheet (DESIGN §8): radius-28 top, surface, grabber, dim backdrop. From 1024 px it is a
 * centred modal, 560 px wide. Closes on Escape and on a backdrop click; Tab stays inside.
 * Render it conditionally: mounting plays the arrival.
 * `hero` pins a stage between the header and the scrolling body (a studio's live preview); with
 * `wide`, from 1024 px the sheet becomes a wide dialog with the hero on the left.
 * `heroInBody` (with `wide`): on a phone the hero scrolls with the body as its first item instead of
 * being pinned; from 1024 px it is the same desktop studio (hero left, the body scrolling on its own).
 */
export function Sheet({ title, caption, onClose, children, footer, testId, tall = false, hero, wide = false, heroInBody = false, heroAfter = false }: {
  title: string;
  caption?: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned bar at the bottom (primary action). */
  footer?: ReactNode;
  testId?: string;
  tall?: boolean;
  hero?: ReactNode;
  wide?: boolean;
  heroInBody?: boolean;
  /** with heroInBody: on a phone the hero follows the controls (a type whose preview reads best after the inputs). */
  heroAfter?: boolean;
}) {
  const grid = Boolean(hero) && wide;
  const inBody = grid && heroInBody;
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog, onClose);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center lg:items-center lg:p-6">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-dim" />
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={title} data-testid={testId} tabIndex={-1}
        className={clsx("relative flex w-full max-w-app animate-sheet flex-col rounded-t-sheet bg-surface shadow-2 outline-none",
          "lg:animate-modal lg:rounded-sheet",
          grid ? "lg:grid lg:h-[min(92dvh,900px)] lg:max-w-[min(1360px,calc(100vw-48px))] lg:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-[auto_minmax(0,1fr)_auto]" : "lg:max-w-[560px]",
          tall ? clsx("h-[92dvh]", !grid && "lg:h-[min(88dvh,880px)]") : clsx("max-h-[92dvh]", !grid && "lg:max-h-[88dvh]"))}>
        <div aria-hidden className="mx-auto mt-2 h-[5px] w-[38px] shrink-0 rounded-pill bg-ink-3 lg:hidden" />
        <header className={clsx("flex shrink-0 items-start gap-3 px-gutter pb-3 pt-3 lg:px-6 lg:pt-5", grid && "lg:col-span-2")}>
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-title">{title}</h2>
            {caption ? <p className="text-caption text-ink-2">{caption}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" data-testid="sheet-close"
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-pill text-ink lg:transition-colors lg:hover:bg-sunken">
            <X size={22} strokeWidth={1.75} aria-hidden />
          </button>
        </header>
        {hero && !inBody ? <div className={clsx("shrink-0", grid && "lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:min-h-0 lg:pb-6 lg:pl-6")}>{hero}</div> : null}
        {/* inBody: one scroller on a phone (hero, then the body); from 1024 px the scroller dissolves (contents) so
            the hero takes the left column and the body its own scrolling column on the right */}
        <div className={clsx("min-h-0 flex-1 overflow-y-auto px-gutter pb-5", inBody ? "lg:contents" : "lg:px-6", grid && !inBody && "lg:col-start-2 lg:row-start-2")}>
          {inBody ? (
            <>
              {heroAfter ? null : <div className="pb-4 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:min-h-0 lg:pb-6 lg:pl-6">{hero}</div>}
              <div data-slot="sheet-controls" className="lg:col-start-2 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-5">{children}</div>
              {heroAfter ? <div className="pt-4 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:min-h-0 lg:pt-0 lg:pb-6 lg:pl-6">{hero}</div> : null}
            </>
          ) : children}
        </div>
        {footer ? <div className={clsx("shrink-0 border-t border-line bg-surface px-gutter pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] lg:rounded-b-sheet lg:px-6 lg:pb-4", grid && "lg:col-start-2 lg:row-start-3 lg:rounded-bl-none")}>{footer}</div> : null}
      </div>
    </div>
  );
}
