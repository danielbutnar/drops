"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { joinAsGuest, logIn, secureAccount, signUp } from "@/lib/auth/actions";
import { errorCode, friendlyError } from "@/lib/errors";

type View = "choose" | "signup" | "login" | "secure";
type AuthSheetApi = { open: (view?: View) => void; close: () => void; isOpen: boolean };

const AuthSheetContext = createContext<AuthSheetApi | null>(null);

/** Opens the join / sign up / log in / secure-account sheet from anywhere. */
export function useAuthSheet(): AuthSheetApi {
  const api = useContext(AuthSheetContext);
  if (!api) throw new Error("useAuthSheet must be used inside <AuthSheetProvider>");
  return api;
}

const fieldClass =
  "h-14 w-full rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none";

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-caption text-ink-2">{label}</span>
      <input className={fieldClass} {...input} />
      {hint ? <span className="text-caption text-ink-2">{hint}</span> : null}
    </label>
  );
}

function ErrorLine({ message }: { message: string | null }) {
  return message ? <p role="alert" data-testid="auth-error" className="rounded-well bg-warn-soft px-3 py-2 text-chip text-warn">{message}</p> : null;
}

export function AuthSheetProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View | null>(null);
  const open = useCallback((next: View = "choose") => setView(next), []);
  const close = useCallback(() => setView(null), []);
  const api = useMemo(() => ({ open, close, isOpen: view !== null }), [open, close, view]);
  return (
    <AuthSheetContext value={api}>
      {children}
      {view ? <AuthSheet view={view} setView={setView} onClose={close} /> : null}
    </AuthSheetContext>
  );
}

function AuthSheet({ view, setView, onClose }: { view: View; setView: (v: View) => void; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [handle, setHandle] = useState("");

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(errorCode(e) === "unknown" ? "That didn't work. Check the details and try again." : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const onGuest = () => run(async () => {
    const guest = await joinAsGuest();
    toast(`You're @${guest.handle}. You can vote, like and enter.`);
    onClose();
  });
  const onSignup = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await signUp({ email, password, handle: handle.trim().toLowerCase() });
      onClose();
      router.push("/welcome");
    });
  };
  const onLogin = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await logIn({ email, password });
      toast("Welcome back.");
      onClose();
    });
  };
  const onSecure = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await secureAccount({ email, password });
      // Same user id, new facts (is_guest is now false): reload the profile so the chip goes.
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      toast("Account secured. Everything you made is still yours.");
      onClose();
      router.refresh();
    });
  };

  if (view === "choose") {
    return (
      <Sheet title="Join Drops" caption="Create with the artists you love. No email needed to start." onClose={onClose} testId="auth-sheet">
        <div className="flex flex-col gap-3">
          <Button block loading={busy} onClick={onGuest} data-testid="join-one-tap">Join in one tap</Button>
          <Button block variant="secondary" onClick={() => { setError(null); setView("signup"); }} data-testid="signup-open">Sign up with email</Button>
          <Button block variant="tertiary" onClick={() => { setError(null); setView("login"); }} data-testid="login-open">Log in</Button>
          <ErrorLine message={error} />
          <p className="text-caption text-ink-2">One tap gives you a real account with a generated name. Add an email later to keep it.</p>
        </div>
      </Sheet>
    );
  }

  if (view === "signup") {
    return (
      <Sheet title="Sign up" caption="Email, password and a handle. No confirmation email." onClose={onClose} testId="auth-sheet">
        <form onSubmit={onSignup} className="flex flex-col gap-3" noValidate>
          <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="signup-email" />
          <Field label="Password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters" data-testid="signup-password" />
          <Field label="Handle" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={24} value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))} hint="3 to 24 letters, numbers, - or _" data-testid="signup-handle" />
          <ErrorLine message={error} />
          <Button type="submit" block loading={busy} disabled={email === "" || password.length < 8 || handle.length < 3} data-testid="signup-submit">Create account</Button>
          <button type="button" className="h-11 text-chip text-ink-2 underline" onClick={() => { setError(null); setView("login"); }}>I already have an account</button>
        </form>
      </Sheet>
    );
  }

  if (view === "login") {
    return (
      <Sheet title="Log in" onClose={onClose} testId="auth-sheet">
        <form onSubmit={onLogin} className="flex flex-col gap-3" noValidate>
          <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password" />
          <ErrorLine message={error} />
          <Button type="submit" block loading={busy} disabled={email === "" || password === ""} data-testid="login-submit">Log in</Button>
          <button type="button" className="h-11 text-chip text-ink-2 underline" onClick={() => { setError(null); setView("signup"); }}>Create an account instead</button>
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet title="Secure your account" caption="Add an email and password. You keep your handle, entries, votes and credits." onClose={onClose} testId="auth-sheet">
      <form onSubmit={onSecure} className="flex flex-col gap-3" noValidate>
        <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="secure-email" />
        <Field label="Password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 8 characters" data-testid="secure-password" />
        <ErrorLine message={error} />
        <Button type="submit" block loading={busy} disabled={email === "" || password.length < 8} data-testid="secure-submit">Secure account</Button>
      </form>
    </Sheet>
  );
}
