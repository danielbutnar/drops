"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/States";

/** Route-level error boundary: a calm card and a retry. Never a stack trace. */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") console.warn("[drops] route error", error);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col justify-center px-gutter">
      <ErrorState message="This page didn't load. Try again." onRetry={reset} />
    </div>
  );
}
