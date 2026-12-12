"use client";

import clsx from "clsx";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Component, type ReactNode } from "react";
import { friendlyError } from "@/lib/errors";
import { Button } from "@/components/ui/Button";

/** Loading block in the final layout (DESIGN §8). Art slots are plain sunken. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("animate-skeleton rounded-well bg-sunken", className)} />;
}

export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={clsx("flex flex-col gap-3", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-[72px] rounded-field" />
      ))}
    </div>
  );
}

/** Full-screen loading shape used as the Suspense fallback of a route. */
export function ScreenSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4 px-gutter py-6">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-40 rounded-card" />
      <SkeletonRows rows={3} />
    </div>
  );
}

/** Empty: no colour. A dashed slot with a heading, one sentence, one action. */
export function EmptyState({ title, body, action, className, testId }: { title: string; body?: string; action?: ReactNode; className?: string; testId?: string }) {
  return (
    <div data-testid={testId ?? "empty-state"} className={clsx("slot flex flex-col items-center gap-2 px-5 py-8 text-center", className)}>
      <h2 className="font-serif text-heading">{title}</h2>
      {body ? <p className="text-body text-ink-2">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Error: one readable line and a retry. Never red, never a raw error string. */
export function ErrorState({ error, onRetry, message, className }: { error?: unknown; onRetry?: () => void; message?: string; className?: string }) {
  const line = message ?? (error === undefined ? "Couldn't load this. Try again." : friendlyError(error));
  return (
    <div role="alert" data-testid="error-state" className={clsx("flex flex-col items-center gap-3 rounded-card bg-surface p-6 text-center shadow-1", className)}>
      <AlertCircle size={22} strokeWidth={1.75} className="text-warn" aria-hidden />
      <p className="text-body">{line === "Something went wrong. Try again." ? "Couldn't load this. Try again." : line}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} icon={<RefreshCw size={16} aria-hidden />}>Retry</Button>
      ) : null}
    </div>
  );
}

type BoundaryProps = { children: ReactNode; fallback?: ReactNode };
type BoundaryState = { failed: boolean };

/**
 * Catches render errors in a subtree and shows the calm error card. The error is logged for
 * developers; the person on the phone never sees a stack.
 */
export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (process.env.NODE_ENV !== "production") console.warn("[drops] render error", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      this.props.fallback ?? (
        <div className="px-gutter py-6">
          <ErrorState message="This part of the page didn't load." onRetry={() => this.setState({ failed: false })} />
        </div>
      )
    );
  }
}
