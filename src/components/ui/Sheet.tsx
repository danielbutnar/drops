"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

/**
 * Bottom sheet (DESIGN §8): radius-32 top, surface, grabber, dim backdrop. Closes on Escape and
 * on a backdrop tap. Render it conditionally: mounting plays the arrival.
 */
export function Sheet({ title, caption, onClose, children, footer, testId, tall = false }: {
  title: string;
  caption?: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned bar at the bottom (primary action). */
  footer?: ReactNode;
  testId?: string;
  tall?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-dim" />
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId}
        className={clsx("relative flex w-full max-w-app animate-sheet flex-col rounded-t-sheet bg-surface shadow-2", tall ? "h-[92dvh]" : "max-h-[92dvh]")}>
        <div aria-hidden className="mx-auto mt-2 h-[5px] w-[38px] shrink-0 rounded-pill bg-ink-3" />
        <header className="flex shrink-0 items-start gap-3 px-gutter pb-3 pt-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-title">{title}</h2>
            {caption ? <p className="text-caption text-ink-2">{caption}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" data-testid="sheet-close"
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-pill text-ink">
            <X size={22} strokeWidth={1.75} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-gutter pb-5">{children}</div>
        {footer ? <div className="shrink-0 border-t border-line bg-surface px-gutter pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">{footer}</div> : null}
      </div>
    </div>
  );
}
