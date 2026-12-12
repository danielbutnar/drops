"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ChevronRight, FileText, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SecureRow } from "@/components/auth/AccountNotices";
import { AuthHeading, AuthPage, InlineError, inputClass } from "@/components/auth/ui";
import { Avatar } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { deleteAccount, logOut } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { friendlyError } from "@/lib/errors";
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
  const [sheet, setSheet] = useState<"logout" | "delete" | null>(null);
  const [consentOverride, setConsentOverride] = useState<boolean | null>(null);
  const [savingConsent, setSavingConsent] = useState(false);
  const email = useQuery({
    queryKey: qk.profileTab(session.userId ?? "", "settings-email"),
    enabled: session.userId !== null && !session.isGuest,
    queryFn: async () => (await getSupabase().auth.getUser()).data.user?.email ?? null,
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
                {session.isGuest ? "Guest account, not secured yet" : email.data ?? "Email and password"}
              </span>
            </span>
          </div>
        </Group>
        <SecureRow profileId={profile.id} />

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
        <Sheet title={`Log out of @${profile.handle}?`} caption={session.isGuest ? "You're a guest: on this phone, Continue as guest brings you back. Secure the account to use it anywhere." : "You can log back in any time with your email and password."}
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
