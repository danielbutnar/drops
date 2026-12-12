"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BarChart3, ChevronRight, FileText, KeyRound, LogOut, Mail, PlusSquare, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SecureRow } from "@/components/auth/AccountNotices";
import { AuthHeading, AuthPage, InlineError, PasswordField, Rule, TextField, inputClass } from "@/components/auth/ui";
import { Avatar } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { changeEmail, changePassword, deleteAccount, logOut } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { errorCode, friendlyError } from "@/lib/errors";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";

const rowClass = "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-sunken";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-micro uppercase text-ink-2">{title}</h2>
      <div className="flex flex-col divide-y divide-line overflow-hidden rounded-field bg-surface shadow-1">{children}</div>
    </section>
  );
}

/** /settings: account, privacy (insights consent), legal, log out (confirmed), delete account (typed). */
export function SettingsScreen() {
  const router = useRouter();
  const session = useSession();
  const queryClient = useQueryClient();
  const { toast, toastError } = useToast();
  const [sheet, setSheet] = useState<"logout" | "delete" | "email" | "password" | null>(null);
  const [consentOverride, setConsentOverride] = useState<boolean | null>(null);
  const [savingConsent, setSavingConsent] = useState(false);
  const login = useQuery({
    queryKey: qk.profileTab(session.userId ?? "", "settings-login"),
    enabled: session.userId !== null && !session.isGuest,
    queryFn: async () => {
      const user = (await getSupabase().auth.getUser()).data.user;
      const providers = Array.isArray(user?.app_metadata?.providers) ? (user.app_metadata.providers as string[]) : [];
      return { email: user?.email ?? null, hasPassword: providers.includes("email") };
    },
  });

  if (session.status === "loading" || (session.status === "signed_in" && !session.profile)) return <ScreenSkeleton />;
  if (session.status === "signed_out" || !session.profile || !session.userId) {
    return (
      <AuthPage backHref="/" testId="settings-page">
        <AuthHeading title="Settings" caption="Log in to change your account." />
        <LinkButton href="/login?next=%2Fsettings" block>Log in</LinkButton>
      </AuthPage>
    );
  }
  const profile = session.profile;
  const userId = session.userId;
  const consent = consentOverride ?? profile.consent_insights;

  const toggleConsent = async () => {
    const nextValue = !consent;
    setConsentOverride(nextValue);
    setSavingConsent(true);
    try {
      const { error } = await getSupabase().from("profiles").update({ consent_insights: nextValue }).eq("id", userId);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: qk.me(userId) });
      toast(nextValue ? "You're counted in anonymous insights." : "You're out of insights from now on.");
    } catch (e) {
      setConsentOverride(!nextValue);
      toastError(e);
    } finally {
      setSavingConsent(false);
    }
  };

  return (
    <AuthPage backHref="/u/me" testId="settings-page">
      <AuthHeading title="Settings" />
      <div className="flex flex-col gap-6">
        <Group title="Account">
          <div className="flex items-center gap-3 px-4 py-3">
            <Avatar name={profile.display_name || profile.handle} avatar={profile.avatar} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label">@{profile.handle}</span>
              <span className="block truncate text-caption text-ink-2" data-testid="settings-account-kind">
                {session.isGuest ? "Guest account, not secured yet" : profile.display_name || profile.handle}
              </span>
            </span>
          </div>
          {session.isGuest ? null : (
            <>
              <button type="button" onClick={() => setSheet("email")} disabled={!login.data?.hasPassword} className={clsx(rowClass, "disabled:opacity-100")} data-testid="settings-email">
                <Mail size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-label">Email</span>
                  <span className="block truncate text-caption text-ink-2">{login.data ? (login.data.hasPassword ? login.data.email : "Managed by Google") : "–"}</span>
                </span>
                {login.data?.hasPassword ? <ChevronRight size={18} className="text-ink-3" aria-hidden /> : null}
              </button>
              <button type="button" onClick={() => setSheet("password")} className={rowClass} data-testid="settings-password">
                <KeyRound size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden />
                <span className="flex-1 text-label">{login.data && !login.data.hasPassword ? "Set a password" : "Change password"}</span>
                <ChevronRight size={18} className="text-ink-3" aria-hidden />
              </button>
            </>
          )}
        </Group>
        <SecureRow profileId={profile.id} />

        <Group title="Create">
          <Link href="/open" className={rowClass} data-testid="settings-open-drop"><PlusSquare size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden /><span className="flex-1 text-label">Open a Drop</span><ChevronRight size={18} className="text-ink-3" aria-hidden /></Link>
          {profile.kind !== "fan" ? (
            <Link href="/insights" className={rowClass} data-testid="settings-insights"><BarChart3 size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden /><span className="flex-1 text-label">Insights</span><ChevronRight size={18} className="text-ink-3" aria-hidden /></Link>
          ) : null}
        </Group>

        <Group title="Privacy">
          <button type="button" role="switch" aria-checked={consent} disabled={savingConsent} onClick={() => void toggleConsent()} data-testid="settings-consent" className={rowClass}>
            <span className="min-w-0 flex-1">
              <span className="block text-label">Anonymous insights</span>
              <span className="block text-caption text-ink-2">Artists see totals by city and taste, never you. {consent ? "You're counted." : "You're not counted."}</span>
            </span>
            <span aria-hidden className={clsx("flex h-8 w-[52px] shrink-0 items-center rounded-pill p-1 transition-colors duration-[180ms]", consent ? "bg-volt" : "bg-raised")}>
              <span className={clsx("h-6 w-6 rounded-pill transition-transform duration-[180ms] ease-drop", consent ? "translate-x-5 bg-volt-ink" : "bg-ink-2")} />
            </span>
          </button>
        </Group>

        <Group title="About">
          <Link href="/terms" className={rowClass} data-testid="settings-terms"><FileText size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden /><span className="flex-1 text-label">Terms</span><ChevronRight size={18} className="text-ink-3" aria-hidden /></Link>
          <Link href="/privacy" className={rowClass} data-testid="settings-privacy"><ShieldCheck size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden /><span className="flex-1 text-label">Privacy Policy</span><ChevronRight size={18} className="text-ink-3" aria-hidden /></Link>
        </Group>

        <Group title="Session">
          <button type="button" onClick={() => setSheet("logout")} className={rowClass} data-testid="logout">
            <LogOut size={20} strokeWidth={1.75} className="text-ink-2" aria-hidden /><span className="flex-1 text-label">Log out</span>
          </button>
          <button type="button" onClick={() => setSheet("delete")} className={rowClass} data-testid="delete-open">
            <Trash2 size={20} strokeWidth={1.75} className="text-amber" aria-hidden /><span className="flex-1 text-label text-amber">Delete account</span>
          </button>
        </Group>
      </div>

      {sheet === "logout" ? (
        <Sheet title={`Log out of @${profile.handle}?`} caption={session.isGuest ? "You're a guest: on this device, Continue as guest brings you back. Secure the account to use it anywhere." : login.data && !login.data.hasPassword ? "You can log back in any time with Google." : "You can log back in any time with your email and password."}
          onClose={() => setSheet(null)} testId="logout-sheet">
          <div className="flex flex-col gap-3 pt-2">
            <Button block variant="secondary" data-testid="logout-confirm" onClick={() => void (async () => {
              try {
                await logOut();
                toast("Logged out.");
                router.replace("/");
              } catch (e) {
                toastError(e);
              }
            })()}>Log out</Button>
            <Button block variant="tertiary" onClick={() => setSheet(null)}>Cancel</Button>
          </div>
        </Sheet>
      ) : null}
      {sheet === "delete" ? <DeleteSheet handle={profile.handle} onClose={() => setSheet(null)} /> : null}
      {sheet === "email" && login.data?.email ? (
        <EmailSheet current={login.data.email} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void login.refetch(); toast("Email changed. Use it next time you log in."); }} />
      ) : null}
      {sheet === "password" && login.data ? (
        <PasswordSheet email={login.data.hasPassword ? login.data.email : null} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void login.refetch(); toast("Password changed."); }} />
      ) : null}
    </AuthPage>
  );
}

function DeleteSheet({ handle, onClose }: { handle: string; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = typed.trim().replace(/^@/, "").toLowerCase() === handle;
  const onDelete = async () => {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(handle);
      setDeleted(true);
    } catch (e) {
      setBusy(false);
      const code = e instanceof Error ? e.message : "";
      setError(code === "demo_account" ? "This is a demo account run by the Drops team, so it can't be deleted here." : friendlyError(e));
    }
  };
  if (deleted) {
    return (
      <Sheet title="Account deleted" caption={`@${handle} and everything it made are gone.`} onClose={() => window.location.replace("/")} testId="delete-done">
        <div className="pt-2">
          {/* A full reload: no in-memory session of the deleted account survives. */}
          <Button block onClick={() => window.location.replace("/")} data-testid="delete-done-home">Back to Drops</Button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Delete your account?" caption="This removes your profile, entries, remixes, votes, likes, comments and follows. It can't be undone." onClose={onClose} testId="delete-sheet">
      <form onSubmit={(e) => { e.preventDefault(); void onDelete(); }} className="flex flex-col gap-3 pt-2">
        <label className="flex flex-col gap-2">
          <span className="text-label text-ink-2">Type <span className="font-semibold text-ink">{handle}</span> to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off"
            className={inputClass} data-testid="delete-confirm-input" />
        </label>
        {error ? <InlineError>{error}</InlineError> : null}
        <Button type="submit" block variant="secondary" loading={busy} disabled={!ok} data-testid="delete-confirm" className="text-amber">Delete account</Button>
        <Button block variant="tertiary" onClick={onClose}>Keep my account</Button>
      </form>
    </Sheet>
  );
}

function EmailSheet({ current, onClose, onDone }: { current: string; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && password !== "";
  const onSubmit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await changeEmail({ email, currentPassword: password });
      onDone();
    } catch (e) {
      setBusy(false);
      const code = errorCode(e);
      setError(code === "invalid_credentials" ? "That's not your current password." : friendlyError(e));
    }
  };
  return (
    <Sheet title="Change email" caption={`Now: ${current}`} onClose={onClose} testId="email-sheet">
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} noValidate className="flex flex-col gap-4 pt-2">
        <TextField label="New email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)} data-testid="change-email" />
        <PasswordField label="Current password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="change-email-password" />
        {error ? <InlineError>{error}</InlineError> : null}
        <Button type="submit" block loading={busy} disabled={!valid} data-testid="change-email-submit">Save email</Button>
      </form>
    </Sheet>
  );
}

function PasswordSheet({ email, onClose, onDone }: { email: string | null; onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = next.length >= 8 && next.length <= 72 && (email === null || current !== "");
  const onSubmit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await changePassword({ email, current: email ? current : null, next });
      onDone();
    } catch (e) {
      setBusy(false);
      setError(friendlyError(e));
    }
  };
  return (
    <Sheet title={email ? "Change password" : "Set a password"} caption={email ? undefined : "Then you can also log in with your email and this password."} onClose={onClose} testId="password-sheet">
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} noValidate className="flex flex-col gap-4 pt-2">
        {email ? <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden className="sr-only" /> : null}
        {email ? <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} data-testid="change-password-current" /> : null}
        <div className="flex flex-col gap-2">
          <PasswordField label="New password" autoComplete="new-password" maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} data-testid="change-password-new" />
          <ul aria-label="Password rules"><Rule ok={next.length >= 8}>At least 8 characters</Rule></ul>
        </div>
        {error ? <InlineError>{error}</InlineError> : null}
        <Button type="submit" block loading={busy} disabled={!valid} data-testid="change-password-submit">Save password</Button>
      </form>
    </Sheet>
  );
}
