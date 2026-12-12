"use client";

import { useQueryClient } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthHeading, AuthPage, InlineError, PasswordField, Rule, TextField, linkClass } from "@/components/auth/ui";
import { Button, LinkButton } from "@/components/ui/Button";
import { ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { secureAccount, sendPasswordReset, setNewPassword } from "@/lib/auth/actions";
import { safeNext } from "@/lib/auth/next";
import { useSession } from "@/lib/auth/session";
import { errorCode, friendlyError } from "@/lib/errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function messageFor(code: string | null): string | null {
  if (!code) return null;
  if (code === "invalid_email") return "Enter a valid email, like name@example.com.";
  if (code === "unknown") return "That didn't work. Try again.";
  return friendlyError({ message: code });
}

/** /forgot: Supabase mails a reset link. The default mailer sends few mails an hour: say so calmly. */
export function ForgotScreen() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState(() => params.get("email") ?? "");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) return setError("invalid_email");
    setBusy(true);
    setError(null);
    try {
      await sendPasswordReset(value);
      setSentTo(value);
    } catch (err) {
      const code = errorCode(err);
      setError(code === "rate_limited" ? "mail_limit" : err instanceof Error && err.message.startsWith("mail_") ? err.message : code);
    } finally {
      setBusy(false);
    }
  };

  const loginHref = `/login?next=${encodeURIComponent(next)}`;
  if (sentTo) {
    return (
      <AuthPage backHref={loginHref} testId="forgot-page">
        <div className="flex flex-col animate-rise" data-testid="forgot-sent">
          <MailCheck size={40} strokeWidth={1.5} className="mb-4 text-ink" aria-hidden />
          <AuthHeading title="Check your inbox" caption={<>If there&rsquo;s a Drops account for <span className="text-ink">{sentTo}</span>, a link to reset the password is on its way. It can take a few minutes, so check spam too.</>} />
          <p className="text-body text-ink-2">Nothing after 15 minutes? Our mail service sends a limited number of emails an hour, so try again a little later.</p>
          <LinkButton href={loginHref} block variant="secondary" className="mt-8">Back to log in</LinkButton>
        </div>
      </AuthPage>
    );
  }

  return (
    <AuthPage backHref={loginHref} testId="forgot-page">
      <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col animate-rise">
        <AuthHeading title="Reset your password" caption="Enter the email you signed up with. We'll send you a link to choose a new password." />
        <TextField label="Email" type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email"
          error={error === "mail_limit" ? "We've sent a lot of emails this hour. Try again in a little while."
            : error === "mail_invalid" ? "We can't send email to that address. Check it and try again."
            : error === "mail_unavailable" ? "We couldn't send the email just now. Try again later." : messageFor(error)} />
        <Button type="submit" block loading={busy} disabled={email.trim() === ""} className="mt-6" data-testid="forgot-submit">Send link</Button>
      </form>
    </AuthPage>
  );
}

/** /reset: the link from the mail signed this browser in (via /auth/callback); set a new password. */
export function ResetScreen() {
  const router = useRouter();
  const session = useSession();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading") return <ScreenSkeleton />;
  if (session.status === "signed_out") {
    return (
      <AuthPage backHref="/login" testId="reset-page">
        <AuthHeading title="This link has expired" caption="Reset links work once and for a limited time. Ask for a new one." />
        <LinkButton href="/forgot" block data-testid="reset-new-link">Send a new link</LinkButton>
      </AuthPage>
    );
  }

  const ok = password.length >= 8 && password.length <= 72;
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await setNewPassword(password);
      toast("Password changed. You're logged in.");
      router.replace("/");
    } catch (err) {
      setBusy(false);
      setError(errorCode(err));
    }
  };

  return (
    <AuthPage backHref="/" testId="reset-page">
      <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col animate-rise">
        <AuthHeading title="Choose a new password" caption={session.profile ? <>For @{session.profile.handle}</> : undefined} />
        <PasswordField label="New password" name="new-password" autoComplete="new-password" autoFocus required maxLength={72} value={password}
          onChange={(e) => setPassword(e.target.value)} data-testid="reset-password" error={messageFor(error)} />
        <ul className="mt-3 flex flex-col gap-2" aria-label="Password rules">
          <Rule ok={password.length >= 8}>At least 8 characters</Rule>
        </ul>
        <Button type="submit" block loading={busy} disabled={!ok} className="mt-6" data-testid="reset-submit">Save password</Button>
      </form>
    </AuthPage>
  );
}

/** /secure: a guest sets an email and password and keeps everything (same account id). */
export function SecureScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading" || (session.status === "signed_in" && !session.profile)) return <ScreenSkeleton />;
  if (session.status === "signed_out") {
    return (
      <AuthPage backHref={next} testId="secure-page">
        <AuthHeading title="Log in first" caption="Securing an account works for the account you're using on this device." />
        <div className="flex flex-col gap-3">
          <LinkButton href={`/login?next=${encodeURIComponent(next)}`} block>Log in</LinkButton>
          <LinkButton href={`/signup?next=${encodeURIComponent(next)}`} block variant="secondary">Sign up</LinkButton>
        </div>
      </AuthPage>
    );
  }
  if (!session.isGuest) {
    return (
      <AuthPage backHref={next} testId="secure-page">
        <AuthHeading title="You're all set" caption={<>@{session.profile?.handle} already has an email and password.</>} />
        <LinkButton href={next} block variant="secondary">Back</LinkButton>
      </AuthPage>
    );
  }

  const value = email.trim().toLowerCase();
  const ok = EMAIL_RE.test(value) && password.length >= 8 && password.length <= 72;
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(value)) return setError("invalid_email");
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await secureAccount({ email: value, password });
      // Same user id, new facts (is_guest is now false): reload the profile so the chip goes.
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      toast("Account secured. Everything you made is still yours.");
      router.replace(next);
    } catch (err) {
      setBusy(false);
      setError(errorCode(err));
    }
  };

  return (
    <AuthPage backHref={next} testId="secure-page">
      <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col animate-rise">
        <AuthHeading title="Secure your account" caption={<>Add an email and password to @{session.profile?.handle}. You keep your handle, entries, votes and credits, and can log in on any device.</>} />
        <div className="flex flex-col gap-4">
          <TextField label="Email" type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="secure-email" />
          <PasswordField label="Password" name="new-password" autoComplete="new-password" required maxLength={72} value={password}
            onChange={(e) => setPassword(e.target.value)} data-testid="secure-password" />
        </div>
        <ul className="mt-3 flex flex-col gap-2" aria-label="Password rules">
          <Rule ok={password.length >= 8}>At least 8 characters</Rule>
        </ul>
        {error ? (
          <div className="mt-4">
            <InlineError>
              {error === "email_taken" ? <>There&rsquo;s already an account with this email. <Link href={`/login?next=${encodeURIComponent(next)}&email=${encodeURIComponent(value)}`} className={linkClass}>Log in to it instead?</Link></> : messageFor(error)}
            </InlineError>
          </div>
        ) : null}
        <Button type="submit" block loading={busy} disabled={!ok} className="mt-6" data-testid="secure-submit">Secure account</Button>
        <p className="mt-4 text-caption text-ink-2">
          By adding an email you agree to our <Link href="/terms" target="_blank" className={linkClass}>Terms</Link> and <Link href="/privacy" target="_blank" className={linkClass}>Privacy Policy</Link>.
        </p>
      </form>
    </AuthPage>
  );
}
