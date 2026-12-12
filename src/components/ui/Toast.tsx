"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { friendlyError } from "@/lib/errors";
import { Stamp } from "@/components/ui/Stamp";

type ToastInput = {
  message: string;
  /** `celebration` is the made-real toast: slides from the top, stays 6 s. */
  tone?: "default" | "celebration";
  /** Tap target, e.g. the moment or the Drop. */
  href?: string;
};
type ToastState = ToastInput & { id: number };

type ToastApi = {
  toast: (input: ToastInput | string) => void;
  /** Shows a readable sentence for any thrown value. Never a stack or a raw database message. */
  toastError: (error: unknown) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}

/** One toast at a time (DESIGN §8): a new one replaces the current one. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ToastState | null>(null);
  const seq = useRef(0);

  const toast = useCallback((input: ToastInput | string) => {
    seq.current += 1;
    setCurrent({ ...(typeof input === "string" ? { message: input } : input), id: seq.current });
  }, []);
  // An empty sentence means "nothing to say" (e.g. the join sheet was closed): no toast.
  const toastError = useCallback((error: unknown) => {
    const message = friendlyError(error);
    if (message !== "") toast(message);
  }, [toast]);

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(
      () => setCurrent((c) => (c?.id === current.id ? null : c)),
      current.tone === "celebration" ? 6000 : 3000,
    );
    return () => window.clearTimeout(timer);
  }, [current]);

  const api = useMemo(() => ({ toast, toastError }), [toast, toastError]);

  return (
    <ToastContext value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-[70] mx-auto flex max-w-app justify-center px-gutter"
        style={current?.tone === "celebration" ? { top: "calc(env(safe-area-inset-top) + 12px)" } : { bottom: "calc(var(--nav-h) + env(safe-area-inset-bottom) + 12px)" }}>
        {current ? (
          current.tone === "celebration" ? (
            <a key={current.id} role="status" data-testid="toast" data-tone="celebration" href={current.href ?? "/inbox"}
              className="pointer-events-auto flex w-full animate-rise items-center gap-3 rounded-card bg-surface p-4 shadow-2">
              <Stamp size={40} />
              <span className="min-w-0">
                <span className="block font-serif text-heading">{"It's real now."}</span>
                <span className="block truncate text-caption text-ink-2">{current.message}</span>
              </span>
              <span className="ml-auto font-hand text-hand text-seal">we did that</span>
            </a>
          ) : (
            <div key={current.id} role="status" data-testid="toast"
              className="pointer-events-auto animate-rise rounded-pill bg-ink px-4 py-3 text-chip text-surface shadow-2">
              {current.message}
            </div>
          )
        ) : null}
      </div>
    </ToastContext>
  );
}
