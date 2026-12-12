"use client";

import clsx from "clsx";
import { AlertTriangle, Check, ChevronLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

/** Inputs: 17 px so iOS never zooms on focus; 56 high; Volt ring on focus (DESIGN §8 field). */
export const inputClass =
  "h-14 w-full min-w-0 rounded-field bg-sunken px-4 text-[1.0625rem] leading-[1.375rem] text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus:shadow-ring-focus focus:outline-none disabled:text-ink-2";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** Shown under the field; replaced by `error` when there is one. */
  hint?: ReactNode;
  error?: ReactNode;
  prefix?: string;
  trailing?: ReactNode;
};

export const TextField = forwardRef<HTMLInputElement, FieldProps>(function TextField({ label, hint, error, prefix, trailing, className, id, ...input }, ref) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = `${fieldId}-note`;
  return (
    <div className={clsx("flex flex-col gap-2", className)}>
      <label htmlFor={fieldId} className="text-label text-ink-2">{label}</label>
      <div className="relative flex items-center">
        {prefix ? <span aria-hidden className="pointer-events-none absolute left-4 text-[1.0625rem] text-ink-2">{prefix}</span> : null}
        <input ref={ref} id={fieldId} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? describedBy : undefined}
          className={clsx(inputClass, prefix && "pl-9", trailing && "pr-14")} {...input} />
        {trailing ? <span className="absolute right-1 flex items-center">{trailing}</span> : null}
      </div>
      <div id={describedBy} aria-live="polite">
        {error ? <InlineError>{error}</InlineError> : hint ? <div className="text-caption text-ink-2">{hint}</div> : null}
      </div>
    </div>
  );
});

export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, "type" | "trailing">>(function PasswordField(props, ref) {
  const [shown, setShown] = useState(false);
  return (
    <TextField ref={ref} {...props} type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      trailing={(
        <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}
          data-testid="password-toggle" className="flex h-12 w-12 items-center justify-center rounded-pill text-ink-2 active:scale-[0.97]">
          {shown ? <EyeOff size={22} strokeWidth={1.75} aria-hidden /> : <Eye size={22} strokeWidth={1.75} aria-hidden />}
        </button>
      )} />
  );
});

/** Amber + icon, never red (DESIGN rule 5). */
export function InlineError({ children, testId = "auth-error" }: { children: ReactNode; testId?: string }) {
  return (
    <div role="alert" data-testid={testId} className="flex items-start gap-2 rounded-well bg-warn-soft px-3 py-2.5 text-chip text-warn">
      <AlertTriangle size={16} strokeWidth={2} className="mt-px shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A rule under a field: passed = Volt check, pending = hollow dot. Icon + text, never colour alone. */
export function Rule({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={clsx("flex items-center gap-2 text-chip", ok ? "text-ok" : "text-ink-2")} data-ok={ok}>
      {ok ? <Check size={16} strokeWidth={2.5} aria-hidden /> : <span aria-hidden className="mx-[3px] h-2.5 w-2.5 rounded-pill shadow-[inset_0_0_0_1.5px_var(--ink-3)]" />}
      <span>{children}</span>
      <span className="sr-only">{ok ? "(done)" : "(not yet)"}</span>
    </li>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin" aria-hidden />;
}

/** Full-page auth chrome: back, optional progress, then the content in a 20 px gutter. */
export function AuthPage({ onBack, backHref, progress, aside, children, testId }: {
  onBack?: () => void;
  backHref?: string;
  /** [current step (1-based), total] */
  progress?: [number, number];
  aside?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  const backClass = "-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink active:scale-[0.97]";
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)]" data-testid={testId}>
      <div className="flex h-14 items-center gap-3 px-gutter">
        {onBack ? (
          <button type="button" onClick={onBack} aria-label="Back" data-testid="auth-back" className={backClass}>
            <ChevronLeft size={26} strokeWidth={2} aria-hidden />
          </button>
        ) : backHref ? (
          <Link href={backHref} aria-label="Back" data-testid="auth-back" className={backClass}>
            <ChevronLeft size={26} strokeWidth={2} aria-hidden />
          </Link>
        ) : <span className="w-11" />}
        {progress ? (
          <div role="progressbar" aria-label="Sign-up progress" aria-valuemin={1} aria-valuemax={progress[1]} aria-valuenow={progress[0]}
            aria-valuetext={`Step ${progress[0]} of ${progress[1]}`} data-testid="signup-progress" className="flex flex-1 gap-1.5">
            {Array.from({ length: progress[1] }, (_, i) => (
              <span key={i} className={clsx("h-1 flex-1 rounded-pill transition-colors duration-[240ms] ease-drop", i < progress[0] ? "bg-ink" : "bg-raised")} />
            ))}
          </div>
        ) : <span className="flex-1" />}
        {aside ?? <span className="w-11" />}
      </div>
      <div className="flex flex-1 flex-col px-gutter pb-[calc(env(safe-area-inset-bottom)+24px)] pt-4">{children}</div>
    </div>
  );
}

export function AuthHeading({ title, caption }: { title: string; caption?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-2">
      <h1 className="font-display text-display-m [text-wrap:balance]">{title}</h1>
      {caption ? <p className="text-body text-ink-2">{caption}</p> : null}
    </header>
  );
}

/** Google's "G" in its own colours (brand mark; Google's sign-in guidelines ask for it). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export const googleEnabled = process.env.NEXT_PUBLIC_AUTH_GOOGLE === "1";

export function GoogleButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-busy={busy || undefined} data-testid="auth-google"
      className="flex h-14 w-full items-center justify-center gap-3 rounded-pill bg-surface text-label text-ink shadow-[inset_0_0_0_1.5px_var(--line)] active:scale-[0.97] disabled:text-ink-2">
      {busy ? <Spinner /> : <GoogleMark />}
      Continue with Google
    </button>
  );
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-caption text-ink-2" aria-hidden>
      <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
    </div>
  );
}

export const linkClass = "font-semibold text-ink underline decoration-line-2 underline-offset-4";
