"use client";

import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AuthHeading, AuthPage, GoogleButton, InlineError, OrDivider, PasswordField, Rule, Spinner, TextField, googleEnabled, linkClass } from "@/components/auth/ui";
import { Button } from "@/components/ui/Button";
import { ScreenSkeleton } from "@/components/ui/States";
import { completeProfile, isEmailTaken, logOut, signInWithGoogle, signUp } from "@/lib/auth/actions";
import { cleanHandle, HANDLE_RE } from "@/lib/auth/handles";
import { safeNext } from "@/lib/auth/next";
import { useSession } from "@/lib/auth/session";
import { errorCode, friendlyError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";

const EMAIL_STEPS = ["role", "email", "password", "username", "age"] as const;
const GOOGLE_STEPS = ["role", "username", "age"] as const;
type Step = (typeof EMAIL_STEPS)[number];

/** "I'm here as": sets profiles.kind. ?as=brand|artist (the "For artists & brands" links) preselects. */
export type Role = "fan" | "artist" | "brand";
const ROLES: { key: Role; title: string; body: string }[] = [
  { key: "fan", title: "A fan", body: "Take part in Drops: write, design, film, vote, get credited." },
  { key: "artist", title: "An artist", body: "Ask your fans to create with you. The winner is made real." },
  { key: "brand", title: "A brand or festival", body: "Run Drops for your audience: festivals, labels, venues, brands." },
];
const roleFrom = (value: string | null): Role | null => (value === "fan" || value === "artist" || value === "brand" ? value : null);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const normalEmail = (value: string) => value.trim().toLowerCase();

type HandleCheck = { handle: string; state: "available" | "taken" | "blocked" | "error"; suggestions: string[] };

function candidatesFor(base: string): string[] {
  const root = base.replace(/[-_]+$/, "").slice(0, 19) || "fan";
  const n = () => Math.floor(10 + Math.random() * 990);
  return [...new Set([`${root}${n()}`, `${root}_${n()}`, `${root}-fan`, `the_${root}`.slice(0, 24), `${root}.live`.replace(".", "_")])]
    .filter((h) => HANDLE_RE.test(h) && h !== base);
}

/**
 * Sign-up, one step per screen (email → password → username → age + consent), with a progress
 * bar and back. The step lives in the URL (?step=) so the phone's back gesture walks the steps;
 * a step whose earlier answers are missing falls back to the first unanswered one.
 * Google sign-ups (?via=google, already signed in without a profile) only pick a username and
 * confirm their age.
 */
export function SignupFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const session = useSession();
  const next = safeNext(params.get("next"));
  const viaGoogle = params.get("via") === "google";
  const steps: readonly Step[] = viaGoogle ? GOOGLE_STEPS : EMAIL_STEPS;
  const asParam = roleFrom(params.get("as"));
  const [role, setRole] = useState<Role | null>(asParam);
  // Organisers came through "For artists & brands": their path is listed first.
  const rank = (r: Role) => (r === asParam ? 0 : r === "fan" ? 2 : 1);
  const roleOrder = asParam && asParam !== "fan" ? [...ROLES].sort((a, b) => rank(a.key) - rank(b.key)) : ROLES;

  const [email, setEmail] = useState(() => params.get("email") ?? "");
  const [emailOk, setEmailOk] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  // Google sign-ups start from the handle /auth/callback derived from their email.
  const [handleInput, setHandle] = useState<string | null>(null);
  const ownHandle = viaGoogle ? session.profile?.handle ?? null : null;
  const handle = handleInput ?? ownHandle ?? "";
  const [check, setCheck] = useState<HandleCheck | null>(null);
  const [age, setAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ step: Step; code: string } | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const pushed = useRef(0);

  // Live availability, debounced; the state shown is derived (never set synchronously here).
  useEffect(() => {
    if (!HANDLE_RE.test(handle)) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const candidates = candidatesFor(handle);
      try {
        const { data, error: queryError } = await getSupabase().from("profiles").select("handle").in("handle", [handle, ...candidates]);
        if (queryError) throw queryError;
        const taken = new Set((data ?? []).map((row) => row.handle).filter((h) => h !== ownHandle));
        if (alive) setCheck({ handle, state: taken.has(handle) ? "taken" : "available", suggestions: candidates.filter((c) => !taken.has(c)).slice(0, 3) });
      } catch {
        if (alive) setCheck({ handle, state: "error", suggestions: [] });
      }
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [handle, ownHandle]);

  useEffect(() => {
    const onPop = () => {
      pushed.current = Math.max(0, pushed.current - 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const handleState = handle === "" ? "empty" : !HANDLE_RE.test(handle) ? "invalid" : check?.handle === handle ? check.state : "checking";
  const passwordOk = password.length >= 8 && password.length <= 72 && password.toLowerCase() !== normalEmail(email);
  const done: Record<Step, boolean> = {
    role: role !== null,
    email: emailOk !== null && emailOk === normalEmail(email),
    password: passwordOk,
    username: handleState === "available",
    age,
  };

  // The step shown: the one in the URL, unless an earlier step still needs an answer.
  const requested = params.get("step") as Step | null;
  const requestedIndex = Math.max(0, steps.indexOf(requested ?? steps[0]));
  const firstOpen = steps.findIndex((s) => !done[s]);
  const index = firstOpen === -1 ? requestedIndex : Math.min(requestedIndex, firstOpen);
  const step = steps[index];

  const urlFor = (target: Step) => {
    const q = new URLSearchParams(params.toString());
    q.set("step", target);
    return `/signup?${q.toString()}`;
  };
  const goStep = (target: Step) => {
    setError(null);
    window.history.pushState(null, "", urlFor(target));
    pushed.current += 1;
  };
  const back = () => {
    setError(null);
    if (index === 0) {
      router.push(next);
    } else if (pushed.current > 0) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", urlFor(steps[index - 1]));
    }
  };

  // Already signed in with a full account (not mid-sign-up): nothing to do here.
  const signedInFull = !viaGoogle && session.status === "signed_in" && session.profile !== null && !session.isGuest;
  useEffect(() => {
    if (signedInFull && !finished) router.replace(next);
  }, [signedInFull, finished, next, router]);

  if (session.status === "loading" || (viaGoogle && session.status === "signed_in" && !session.profile)) return <ScreenSkeleton />;
  if (signedInFull && !finished) return <ScreenSkeleton />;

  if (session.status === "signed_in" && session.isGuest && session.profile && !finished) {
    return (
      <AuthPage backHref={next} testId="signup-page">
        <AuthHeading title="Keep what you made" caption={<>You&rsquo;re using Drops as @{session.profile.handle}. Add an email and password to this account and keep your entries, votes and credits.</>} />
        <div className="flex flex-col gap-3">
          <Button block onClick={() => router.push(`/secure?next=${encodeURIComponent(next)}`)} data-testid="signup-secure-instead">Secure this account</Button>
          <Button block variant="secondary" onClick={() => void logOut()} data-testid="signup-switch">Start a new account</Button>
        </div>
      </AuthPage>
    );
  }

  if (viaGoogle && session.status === "signed_out") {
    return (
      <AuthPage backHref={next} testId="signup-page">
        <AuthHeading title="Google sign-in didn't finish" caption="Try again, or sign up with your email." />
        <Button block onClick={() => router.replace(`/signup?next=${encodeURIComponent(next)}`)}>Sign up with email</Button>
      </AuthPage>
    );
  }

  const fail = (at: Step, e: unknown) => setError({ step: at, code: errorCode(e) === "unknown" ? "signup_failed" : errorCode(e) });
  const errorFor = (at: Step) => (error?.step === at ? error.code : null);

  const onEmail = async (e: FormEvent) => {
    e.preventDefault();
    const value = normalEmail(email);
    if (!EMAIL_RE.test(value)) return setError({ step: "email", code: "invalid_email" });
    setBusy(true);
    setError(null);
    try {
      if (await isEmailTaken(value)) {
        setError({ step: "email", code: "email_taken" });
        return;
      }
    } catch {
      // The check is a courtesy: the sign-up itself still refuses a taken email.
    } finally {
      setBusy(false);
    }
    setEmailOk(value);
    goStep("password");
  };

  const onPassword = (e: FormEvent) => {
    e.preventDefault();
    if (!passwordOk) return;
    if (handle === "") setHandle(cleanHandle(normalEmail(email).split("@")[0] ?? ""));
    goStep("username");
  };

  const onUsername = (e: FormEvent) => {
    e.preventDefault();
    if (handleState !== "available") return;
    goStep("age");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!age || busy) return;
    setBusy(true);
    setError(null);
    try {
      const kind = role ?? "fan";
      if (viaGoogle) {
        await completeProfile(handle);
        if (kind !== "fan" && session.userId) {
          const { error: kindError } = await getSupabase().from("profiles").update({ kind }).eq("id", session.userId);
          if (kindError) throw kindError;
        }
        await queryClient.invalidateQueries({ queryKey: ["me"] });
      } else {
        setFinished(true);
        await signUp({ email: normalEmail(email), password, handle, kind });
      }
      // No toast: it would sit over onboarding's Continue, which already shows the new @handle.
      setFinished(true);
      router.replace(`/welcome?next=${encodeURIComponent(next)}`);
    } catch (err) {
      setFinished(false);
      const code = errorCode(err);
      setBusy(false);
      if (code === "email_taken") {
        setEmailOk(null);
        setError({ step: "email", code });
        window.history.replaceState(null, "", urlFor("email"));
      } else if (code === "handle_taken") {
        setCheck({ handle, state: "taken", suggestions: candidatesFor(handle).slice(0, 3) });
        setError({ step: "username", code });
        window.history.replaceState(null, "", urlFor("username"));
      } else if (code === "handle_blocked") {
        setCheck({ handle, state: "blocked", suggestions: [] });
        setError({ step: "username", code });
        window.history.replaceState(null, "", urlFor("username"));
      } else if (code === "weak_password") {
        setPassword("");
        setError({ step: "password", code });
        window.history.replaceState(null, "", urlFor("password"));
      } else {
        fail("age", err);
      }
    }
  };

  const onGoogle = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle(next, role ?? undefined);
    } catch (err) {
      setGoogleBusy(false);
      fail("email", err);
    }
  };

  const loginHref = `/login?next=${encodeURIComponent(next)}${email ? `&email=${encodeURIComponent(normalEmail(email))}` : ""}`;
  const stepError = (at: Step) => {
    const code = errorFor(at);
    if (!code) return null;
    if (code === "email_taken") {
      return <>There&rsquo;s already an account with this email. <Link href={loginHref} className={linkClass} data-testid="signup-login-instead">Log in instead?</Link></>;
    }
    if (code === "invalid_email") return "Enter a valid email, like name@example.com.";
    return friendlyError({ message: code });
  };

  return (
    <AuthPage onBack={back} progress={[index + 1, steps.length]} testId="signup-page">
      <div key={step} className="flex flex-1 animate-rise flex-col" data-step={step}>
        {step === "role" ? (
          <form method="post" onSubmit={(e) => { e.preventDefault(); if (role) goStep(steps[1]); }} noValidate className="flex flex-col">
            <AuthHeading title="I'm here as" caption="You can take part either way. Artists and brands open Drops for their fans." />
            <div role="radiogroup" aria-label="I'm here as" className="flex flex-col gap-3">
              {roleOrder.map((r) => (
                <button key={r.key} type="button" role="radio" aria-checked={role === r.key} onClick={() => setRole(r.key)} data-testid="signup-role" data-role={r.key}
                  className={clsx("flex min-h-16 items-center gap-4 rounded-field bg-surface px-4 py-3 text-left transition-shadow duration-[120ms]",
                    role === r.key ? "shadow-[inset_0_0_0_2px_var(--ink)]" : "shadow-[inset_0_0_0_1px_var(--line)]")}>
                  <span className={clsx("flex h-6 w-6 shrink-0 items-center justify-center rounded-pill", role === r.key ? "bg-ink text-paper" : "shadow-[inset_0_0_0_1.5px_var(--line-2)]")}>
                    {role === r.key ? <Check size={14} strokeWidth={3} aria-hidden /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-label">{r.title}</span>
                    <span className="block text-caption text-ink-2">{r.body}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-8">
              <Button type="submit" block disabled={!role} data-testid="signup-next">Continue</Button>
            </div>
            {viaGoogle ? null : (
              <p className="mt-6 text-center text-label text-ink-2">Already on Drops? <Link href={`/login?next=${encodeURIComponent(next)}`} className={linkClass} data-testid="signup-login-link">Log in</Link></p>
            )}
          </form>
        ) : step === "email" ? (
          <form method="post" onSubmit={(e) => void onEmail(e)} noValidate className="flex flex-col">
            <AuthHeading title="What's your email?" caption="You'll use it to log in. We never show it to anyone." />
            {googleEnabled ? (
              <>
                <GoogleButton onClick={() => void onGoogle()} busy={googleBusy} />
                <OrDivider />
              </>
            ) : null}
            <TextField label="Email" type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              autoFocus required value={email} onChange={(e) => { setEmail(e.target.value); if (error?.step === "email") setError(null); }}
              error={stepError("email")} data-testid="signup-email" />
            <Button type="submit" block loading={busy} disabled={email.trim() === ""} className="mt-6" data-testid="signup-next">Continue</Button>
            <p className="mt-6 text-center text-body text-ink-2">
              Have an account? <Link href={loginHref} className={linkClass} data-testid="signup-login-link">Log in</Link>
            </p>
          </form>
        ) : step === "password" ? (
          <form method="post" onSubmit={onPassword} noValidate className="flex flex-col">
            <AuthHeading title="Create a password" caption={<>For <span className="text-ink">{normalEmail(email)}</span></>} />
            {/* Lets password managers save the email together with the new password. */}
            <input type="email" name="username" autoComplete="username" value={normalEmail(email)} readOnly tabIndex={-1} aria-hidden className="sr-only" />
            <PasswordField label="Password" name="new-password" autoComplete="new-password" autoFocus required maxLength={72} value={password}
              onChange={(e) => { setPassword(e.target.value); if (error?.step === "password") setError(null); }}
              error={stepError("password")} data-testid="signup-password" />
            <ul className="mt-3 flex flex-col gap-2" aria-label="Password rules" data-testid="password-rules">
              <Rule ok={password.length >= 8}>At least 8 characters</Rule>
              <Rule ok={password.length > 0 && password.toLowerCase() !== normalEmail(email)}>Not the same as your email</Rule>
            </ul>
            <Button type="submit" block disabled={!passwordOk} className="mt-6" data-testid="signup-next">Continue</Button>
          </form>
        ) : step === "username" ? (
          <form method="post" onSubmit={onUsername} noValidate className="flex flex-col">
            <AuthHeading title="Choose a username" caption={viaGoogle ? "We suggested one from your email. Keep it or make it yours: it's your name in the credits." : "It's your name on Drops and in the credits when your idea is made real."} />
            <TextField label="Username" prefix="@" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              autoFocus required maxLength={24} value={handle} onChange={(e) => { setHandle(cleanHandle(e.target.value)); if (error?.step === "username") setError(null); }}
              data-testid="signup-handle" aria-describedby="handle-status handle-rules" />
            <div id="handle-status" aria-live="polite" className="mt-2 min-h-6" data-testid="handle-status" data-state={handleState}>
              {handleState === "checking" ? (
                <span className="flex items-center gap-2 text-chip text-ink-2"><Spinner /> Checking @{handle}&hellip;</span>
              ) : handleState === "available" ? (
                <span className="flex items-center gap-2 text-chip text-ok"><Check size={16} strokeWidth={2.5} aria-hidden /> @{handle} is available</span>
              ) : handleState === "taken" ? (
                <InlineError testId="handle-taken">@{handle} is taken. Try one of these:</InlineError>
              ) : handleState === "blocked" ? (
                <InlineError testId="handle-blocked">@{handle} can&rsquo;t be used on Drops. Try another.</InlineError>
              ) : handleState === "error" ? (
                <InlineError>Couldn&rsquo;t check that name. Check your connection and try again.</InlineError>
              ) : handleState === "invalid" ? (
                <span className="text-chip text-warn">{handle.length < 3 ? "At least 3 characters." : "Start with a letter or a number."}</span>
              ) : null}
            </div>
            {handleState === "taken" && check?.suggestions.length ? (
              <div className="mt-2 flex flex-wrap gap-2" data-testid="handle-suggestions">
                {check.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => setHandle(s)} data-testid="handle-suggestion"
                    className="flex h-11 items-center rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
                    @{s}
                  </button>
                ))}
              </div>
            ) : null}
            <p id="handle-rules" className="mt-3 text-caption text-ink-2">3 to 24 characters: letters a&ndash;z, numbers, - and _.</p>
            {errorFor("username") && errorFor("username") !== "handle_taken" && errorFor("username") !== "handle_blocked" ? <div className="mt-3"><InlineError>{stepError("username")}</InlineError></div> : null}
            <Button type="submit" block disabled={handleState !== "available"} className="mt-6" data-testid="signup-next">Continue</Button>
          </form>
        ) : (
          <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col">
            <AuthHeading title="One last thing" caption={<>You&rsquo;re joining as <span className="text-ink">@{handle}</span>.</>} />
            <label className="flex min-h-14 cursor-pointer items-center gap-4 rounded-field bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
              <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} data-testid="signup-age"
                className="h-6 w-6 shrink-0 cursor-pointer accent-[var(--volt)]" />
              <span className="text-label">I&rsquo;m 16 or older</span>
            </label>
            <p className="mt-2 text-caption text-ink-2">16 is the age of digital consent in Romania, where Drops runs.</p>
            <p className="mt-6 text-body text-ink-2" data-testid="signup-consent">
              By signing up you agree to our{" "}
              <Link href="/terms" target="_blank" className={linkClass}>Terms</Link> and{" "}
              <Link href="/privacy" target="_blank" className={linkClass}>Privacy Policy</Link>.
            </p>
            {errorFor("age") ? <div className="mt-4"><InlineError>{stepError("age")}</InlineError></div> : null}
            <Button type="submit" block loading={busy} disabled={!age} className="mt-6" data-testid="signup-submit">Sign up</Button>
          </form>
        )}
      </div>
    </AuthPage>
  );
}
