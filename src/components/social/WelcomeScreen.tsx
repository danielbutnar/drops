"use client";

import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { Button } from "@/components/ui/Button";
import { EmptyState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useSession } from "@/lib/auth/session";
import { getSupabase } from "@/lib/supabase/browser";

/** Must match the interests complete_onboarding() understands. */
const INTERESTS = [
  { key: "music", label: "Music" }, { key: "festivals", label: "Festivals" }, { key: "film", label: "Film & TV" }, { key: "brands", label: "Brands" },
  { key: "gaming", label: "Gaming" }, { key: "sport", label: "Sport" }, { key: "comedy", label: "Comedy" }, { key: "creators", label: "Creators" },
] as const;

/**
 * Onboarding, after the account exists (never before the first action): interests (auto-follow),
 * city (optional) and consent for anonymous insights. Skipping is always possible.
 */
export function WelcomeScreen() {
  const router = useRouter();
  const session = useSession();
  const sheet = useAuthSheet();
  const queryClient = useQueryClient();
  const { toast, toastError } = useToast();
  const [picked, setPicked] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (session.status === "loading") return <ScreenSkeleton />;
  if (session.status === "signed_out") {
    return (
      <div className="px-gutter py-6">
        <EmptyState title="Join first" body="One tap gives you an account. Then tell us what you're into." action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
      </div>
    );
  }

  const finish = async (skip: boolean) => {
    setBusy(true);
    try {
      const { data, error } = await getSupabase().rpc("complete_onboarding", {
        p_interests: skip ? [] : picked,
        p_city: skip || city.trim() === "" ? null : city.trim(),
        p_consent_insights: skip ? false : consent,
      });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      const followed = data !== null && typeof data === "object" && !Array.isArray(data) && typeof data.followed === "number" ? data.followed : 0;
      toast(skip ? "You're in." : followed > 0 ? `You're in. Following ${followed} to start.` : "You're in.");
      router.push("/");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) => setPicked((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));

  return (
    <div className="flex flex-col gap-6 px-gutter pb-6 pt-2" data-testid="welcome-page">
      <header>
        <h1 className="font-serif text-display">What are you into?</h1>
        <p className="mt-1 text-body text-ink-2">Pick a few. We follow the right accounts so your feed starts full.</p>
      </header>

      <fieldset>
        <legend className="sr-only">Interests</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((interest) => {
            const on = picked.includes(interest.key);
            return (
              <button key={interest.key} type="button" role="checkbox" aria-checked={on} data-testid="interest-chip" data-interest={interest.key} onClick={() => toggle(interest.key)}
                className={clsx("inline-flex h-11 items-center gap-1.5 rounded-pill px-4 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-surface" : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]")}>
                {on ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}
                {interest.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1.5">
        <span className="text-caption text-ink-2">Your city (optional)</span>
        <input value={city} maxLength={80} autoComplete="address-level2" onChange={(e) => setCity(e.target.value)} data-testid="onboarding-city"
          className="h-14 rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
        <span className="text-caption text-ink-2">Shows artists where their fans are. Never your address, never shown on your profile without you.</span>
      </label>

      <label className="flex min-h-11 items-start gap-3 rounded-field bg-sunken p-4">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent-insights" className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--ink)]" />
        <span className="text-body">
          Count me in anonymous insights
          <span className="block text-caption text-ink-2">Artists see totals by city and taste, never you. Off by default; change it any time.</span>
        </span>
      </label>

      <div className="flex flex-col gap-2">
        <Button block loading={busy} onClick={() => void finish(false)} data-testid="onboarding-next">Continue</Button>
        <Button block variant="tertiary" disabled={busy} onClick={() => void finish(true)} data-testid="onboarding-skip">Skip for now</Button>
      </div>
    </div>
  );
}
