"use client";

import clsx from "clsx";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { isTopDialog, trackDialog } from "@/components/ui/Sheet";

/**
 * An alert that names the consequence before an action that can't be undone (Apple HIG alerts,
 * Material confirmation dialogs). Destructive confirms are red. Escape and the backdrop cancel.
 */
export function ConfirmDialog({ title, body, confirmLabel, cancelLabel = "Cancel", danger = false, irreversible = true, loading = false, onConfirm, onCancel, testId = "confirm-dialog" }: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  irreversible?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const el = dialogRef.current;
    const untrack = el ? trackDialog(el) : () => {};
    // Only the top dialog answers Escape (a confirm stacked over a sheet closes alone).
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && (!el || isTopDialog(el))) { e.stopPropagation(); onCancel(); } };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); untrack(); };
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center px-6">
      <button type="button" aria-label={cancelLabel} tabIndex={-1} onClick={onCancel} className="absolute inset-0 bg-dim" />
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby={`${testId}-title`} data-testid={testId}
        className="relative flex w-full max-w-[340px] animate-sheet flex-col gap-3 rounded-card bg-surface p-5 shadow-2">
        <h2 id={`${testId}-title`} className="font-display text-[1.5rem] uppercase leading-7">{title}</h2>
        <div className="text-body text-ink-2">{body}</div>
        {irreversible ? <p className="text-caption font-semibold text-ink">This can&rsquo;t be undone.</p> : null}
        <div className="mt-1 flex flex-col gap-2">
          <Button block size="sm" variant={danger ? "tertiary" : "primary"} loading={loading} onClick={onConfirm} data-testid="confirm-ok"
            className={clsx(danger && "bg-error! text-paper!")}>
            {confirmLabel}
          </Button>
          <button ref={cancelRef} type="button" onClick={onCancel} data-testid="confirm-cancel"
            className="flex h-11 w-full items-center justify-center rounded-pill text-chip text-ink">
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
