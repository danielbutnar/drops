"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthHeading, AuthPage, GoogleButton, InlineError, OrDivider, PasswordField, TextField, googleEnabled, linkClass } from "@/components/auth/ui";
import { Button } from "@/components/ui/Button";
import { ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { logIn, signInWithGoogle } from "@/lib/auth/actions";
import { safeNext } from "@/lib/auth/next";
import { useSession } from "@/lib/auth/session";
import { errorCode, friendlyError } from "@/lib/errors";

/**
 * /login: email + password, "Forgot password?", "New here? Sign up". Returns to ?next=.
 * Auth forms say method="post": a tap before hydration must never put a password in the URL.
 */
export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const { toast } = useToast();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState(() => params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => (params.get("error") === "link" ? "link" : null));
  const [done, setDone] = useState(false);

  const signedInFull = session.status === "signed_in" && !session.isGuest && session.profile !== null;
  useEffect(() => {
    if (signedInFull && !done) router.replace(next);
  }, [signedInFull, done, next, router]);

  if (session.status === "loading" || (signedInFull && !done)) return <ScreenSkeleton />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (email.trim() === "" || password === "") {
      setError("missing");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setDone(true);
      await logIn({ email, password });
      toast("Welcome back.");
      router.replace(next);
    } catch (err) {
      setDone(false);
      setBusy(false);
      setError(errorCode(err));
    }
  };

  const onGoogle = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle(next);
    } catch (err) {
      setGoogleBusy(false);
      setError(errorCode(err));
    }
  };

  const emailParam = email.trim() ? `&email=${encodeURIComponent(email.trim().toLowerCase())}` : "";
  const message = error === "link" ? "That link has expired or was already used. Ask for a new one below."
    : error === "missing" ? "Enter your email and password."
    : error === "invalid_credentials" ? <>Wrong email or password. <Link href={`/forgot?next=${encodeURIComponent(next)}${emailParam}`} className={linkClass}>Reset your password?</Link></>
    : error === "unknown" ? "We couldn't log you in. Try again."
    : error ? friendlyError({ message: error }) : null;

  return (
    <AuthPage backHref={next} testId="login-page">
      <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-1 flex-col animate-rise">
        <AuthHeading title="Log in to Drops" caption={session.isGuest && session.profile ? <>You&rsquo;re browsing as guest @{session.profile.handle}. Logging in switches to your account.</> : "Vote, create and get credited with the artists you love."} />
        {googleEnabled ? (
          <>
            <GoogleButton onClick={() => void onGoogle()} busy={googleBusy} />
            <OrDivider />
          </>
        ) : null}
        <div className="flex flex-col gap-4">
          <TextField label="Email" type="email" name="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            autoFocus={email === ""} required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" />
          <PasswordField label="Password" name="password" autoComplete="current-password" autoFocus={email !== ""} required value={password}
            onChange={(e) => setPassword(e.target.value)} data-testid="login-password" />
        </div>
        <div className="mt-2 flex justify-end">
          <Link href={`/forgot?next=${encodeURIComponent(next)}${emailParam}`} data-testid="login-forgot"
            className="-mr-2 flex h-11 items-center px-2 text-chip font-semibold text-ink-2 underline decoration-line-2 underline-offset-4">
            Forgot password?
          </Link>
        </div>
        {message ? <div className="mt-2"><InlineError>{message}</InlineError></div> : null}
        <Button type="submit" block loading={busy} className="mt-5" data-testid="login-submit">Log in</Button>
        <p className="mt-auto pt-10 text-center text-body text-ink-2">
          New here? <Link href={`/signup?next=${encodeURIComponent(next)}${emailParam}`} className={linkClass} data-testid="signup-open">Sign up</Link>
        </p>
        <p className="mt-3 text-center text-label text-ink-2">
          Artist or brand? <Link href="/signup?as=brand" className={linkClass} data-testid="for-artists">Open Drops for your fans</Link>
        </p>
      </form>
    </AuthPage>
  );
}
