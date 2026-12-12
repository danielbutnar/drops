"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { precheck } from "@/ai/precheck";
import { LegalLine } from "@/components/auth/LegalLine";
import { PhotoPicker } from "@/components/auth/PhotoPicker";
import { AuthHeading, AuthPage, InlineError, inputClass, linkClass } from "@/components/auth/ui";
import { Avatar } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { ScreenSkeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useToggleFollow } from "@/lib/api/social";
import { safeNext } from "@/lib/auth/next";
import { countryFromLocale, countryList } from "@/lib/countries";
import { useSession } from "@/lib/auth/session";
import { friendlyError } from "@/lib/errors";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import { PROFILE_LITE, type AvatarParams, type ProfileLite } from "@/lib/types";

/** Must match the interests complete_onboarding() understands. */
const INTERESTS = [
  { key: "music", label: "Music" }, { key: "festivals", label: "Festivals" }, { key: "film", label: "Film & TV" }, { key: "brands", label: "Brands" },
  { key: "gaming", label: "Gaming" }, { key: "sport", label: "Sport" }, { key: "comedy", label: "Comedy" }, { key: "creators", label: "Creators" },
] as const;

/** Generated avatars from the DESIGN §3 cover hues (no green: Volt has no rival). [dark, glow, end] */
const LOOKS: { key: string; palette: [string, string, string] }[] = [
  { key: "night", palette: ["#7A1BFF", "#FF2E7E", "#2E6BFF"] },
  { key: "sunset", palette: ["#FF2E7E", "#FFE45C", "#7A1BFF"] },
  { key: "fire", palette: ["#FF7A1F", "#FFE45C", "#FF2E7E"] },
  { key: "lagoon", palette: ["#2E6BFF", "#2EE6D6", "#7A1BFF"] },
  { key: "neon", palette: ["#2EE6D6", "#FF2E7E", "#7A1BFF"] },
  { key: "sun", palette: ["#FFE45C", "#FF7A1F", "#FF2E7E"] },
];

const FAN_STEPS = ["look", "interests", "follow", "city"] as const;
const ORGANISER_STEPS = ["page", "first-drop"] as const;
type Step = (typeof FAN_STEPS)[number] | (typeof ORGANISER_STEPS)[number];

/** Six illustrated faces to choose from, all derived from the handle (stable across visits). */
const faceSeeds = (handle: string) => [handle, `${handle}·2`, `${handle}·3`, `${handle}·4`, `${handle}·5`, `${handle}·6`];

type Suggestion = ProfileLite & { followers_count: number };

/**
 * Onboarding after sign-up (and for anyone who opens /welcome signed in): your look (generated
 * avatar), what you're into (auto-follows), a few accounts to follow, then city + consent for
 * anonymous insights. Every step can be skipped; "Skip for now" finishes with what you picked.
 */
export function Onboarding() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const next = safeNext(params.get("next"));

  if (session.status === "loading" || (session.status === "signed_in" && !session.profile)) return <ScreenSkeleton />;
  if (session.status === "signed_out" || !session.profile || !session.userId) return <WelcomeSignedOut next={next} />;
  return <OnboardingSteps userId={session.userId} handle={session.profile.handle} kind={session.profile.kind}
    savedName={session.profile.display_name || session.profile.handle} savedBio={session.profile.bio ?? ""}
    savedAvatar={(session.profile.avatar as AvatarParams | null) ?? null}
    onDone={() => router.replace(next)} onOpenDrop={() => router.replace("/open")} />;
}

function WelcomeSignedOut({ next }: { next: string }) {
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <div className="flex min-h-dvh flex-col px-gutter pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+24px)]" data-testid="welcome-signed-out">
      <span className="font-wordmark text-[1.5rem] leading-[1.625rem]">Drops</span>
      <div className="flex flex-1 flex-col justify-center gap-4 py-10">
        <h1 className="font-display text-display [text-wrap:balance]">Make it real with the artists you love</h1>
        {/* PRODUCT_MODEL §1, the one sentence. */}
        <p className="text-body text-ink-2">Artists and brands post a challenge, a Drop. Fans answer it with a line, a title, a design or a video. Everyone votes. The winner is made real, and everyone who helped is credited.</p>
      </div>
      <div className="flex flex-col gap-3">
        <LinkButton href={`/signup${q}`} block data-testid="signup-open">Sign up</LinkButton>
        <LinkButton href={`/login${q}`} block variant="secondary" data-testid="welcome-login">Log in</LinkButton>
        <Link href={next} className="flex h-12 items-center justify-center text-label text-ink-2 underline decoration-line-2 underline-offset-4">Look around first</Link>
      </div>
      <Link href="/signup?as=brand" data-testid="for-artists"
        className="mt-4 flex min-h-14 items-center justify-between gap-3 rounded-field bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)]">
        <span><span className="block text-label">For artists &amp; brands</span><span className="block text-caption text-ink-2">Open a Drop: ask your fans, they create, the winner is made real.</span></span>
        <ChevronRight size={18} className="shrink-0 text-ink-3" aria-hidden />
      </Link>
      <LegalLine className="mt-4 text-center" />
    </div>
  );
}

function OnboardingSteps({ userId, handle, kind, savedName, savedBio, savedAvatar, onDone, onOpenDrop }: {
  userId: string; handle: string; kind: string; savedName: string; savedBio: string; savedAvatar: AvatarParams | null;
  onDone: () => void; onOpenDrop: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const organiser = kind !== "fan";
  const STEPS: readonly Step[] = organiser ? ORGANISER_STEPS : FAN_STEPS;
  const [index, setIndex] = useState(0);
  const [name, setName] = useState(savedName);
  const [bio, setBio] = useState(savedBio);
  const [avatar, setAvatar] = useState<AvatarParams | null>(savedAvatar);
  const savedPalette = Array.isArray(savedAvatar?.palette) ? (savedAvatar.palette as unknown[]).join(",") : "";
  const [look, setLook] = useState<string>(() => LOOKS.find((l) => l.palette.join(",") === savedPalette)?.key ?? LOOKS[0].key);
  const seeds = faceSeeds(handle);
  const [face, setFace] = useState<string>(() => (typeof savedAvatar?.seed === "string" && seeds.includes(savedAvatar.seed) ? savedAvatar.seed : handle));
  const [picked, setPicked] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [consent, setConsent] = useState(false);
  // N-22: an optional country (the taste map needs a code, the city is free text); default from
  // the browser's language. Saved only with the consent tick.
  const [country, setCountry] = useState<string>(() => countryFromLocale(typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]) ?? "");
  const [countries] = useState(() => countryList(typeof navigator === "undefined" ? undefined : navigator.language));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const step: Step = STEPS[index];
  const palette = LOOKS.find((l) => l.key === look)?.palette ?? LOOKS[0].palette;

  // Interests are saved without the RPC's auto-follow (desktop audit #26): people choose whom
  // to follow in the next step, starting from none.
  const onboard = async (opts: { city: string | null; consent: boolean; country?: string | null }) => {
    const supabase = getSupabase();
    const { error: rpcError } = await supabase.rpc("complete_onboarding", {
      p_interests: [], p_city: opts.city, p_consent_insights: opts.consent,
      p_country_code: opts.consent && opts.country ? opts.country : undefined,
    });
    if (rpcError) throw rpcError;
    if (picked.length > 0) {
      const { error: interestsError } = await supabase.from("profiles").update({ interests: picked }).eq("id", userId);
      if (interestsError) throw interestsError;
    }
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error && e.message === "name_held" ? "That name can't be used. Try another." : friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = (opts: { city: string | null; consent: boolean; country?: string | null }) => run(async () => {
    await onboard(opts);
    await queryClient.invalidateQueries({ queryKey: qk.me(userId) });
    void queryClient.invalidateQueries({ queryKey: ["feed"] });
    toast(`You're in, @${handle}.`);
    onDone();
  });

  // Fans keep an illustrated face (or their photo); organisers get the designed mark on their palette.
  const avatarToSave = (): AvatarParams => {
    const rest: AvatarParams = { ...(avatar ?? {}) };
    if (organiser) return { ...rest, seed: handle, palette, mark: true };
    delete rest.palette;
    delete rest.mark;
    return { ...rest, seed: face };
  };

  const saveProfile = async (fields: { bio?: string }) => {
    const displayName = name.trim().slice(0, 40) || handle;
    const texts = [displayName !== savedName ? displayName : "", fields.bio && fields.bio !== savedBio ? fields.bio : ""].filter(Boolean);
    // Public words: same AI precheck as Edit profile; held words are not saved.
    const check = texts.length === 0 ? { verdict: "ok" } : await precheck("bio", texts);
    if (check.verdict === "hold") throw new Error("name_held");
    const update: { avatar: AvatarParams; display_name: string; bio?: string } = { avatar: avatarToSave(), display_name: displayName };
    if (fields.bio !== undefined) update.bio = fields.bio.trim().slice(0, 160);
    const { error: updateError } = await getSupabase().from("profiles").update(update).eq("id", userId);
    if (updateError) throw updateError;
    void queryClient.invalidateQueries({ queryKey: qk.me(userId) });
  };

  const onContinue = () => {
    if (step === "look") {
      void run(async () => {
        await saveProfile({});
        setIndex(1);
      });
    } else if (step === "page") {
      void run(async () => {
        await saveProfile({ bio });
        setIndex(1);
      });
    } else if (step === "first-drop") {
      void run(async () => {
        await onboard({ city: null, consent: false });
        await queryClient.invalidateQueries({ queryKey: qk.me(userId) });
        onOpenDrop();
      });
    } else if (step === "interests") {
      setIndex(2);
    } else if (step === "follow") {
      setIndex(3);
    } else {
      void finish({ city: city.trim() === "" ? null : city.trim(), consent, country: country || null });
    }
  };

  const titles: Record<Step, { title: string; caption: string }> = {
    look: { title: "Your name and look", caption: "How you appear on entries, votes and credits. Add a photo, or pick a face." },
    page: { title: "Your page", caption: "Fans see this on every Drop you open: your name, your photo or logo, one line about you." },
    "first-drop": { title: "Open your first Drop", caption: "Ask your fans for a line, a song title, a design or a video. They create, everyone votes, the winner is made real with every author credited." },
    interests: { title: "What are you into?", caption: "Pick a few. Next, choose whose Drops you want to see first." },
    follow: { title: "Follow a few", caption: "Their new Drops land in your feed first." },
    city: { title: "Where are you?", caption: "Optional. It helps artists see where their fans are." },
  };

  return (
    <AuthPage onBack={index > 0 ? () => { setError(null); setIndex(index - 1); } : undefined} progress={[index + 1, STEPS.length]}
      aside={<button type="button" onClick={() => void finish({ city: null, consent: false })} disabled={busy} data-testid="onboarding-skip"
        className="-mr-2 flex h-11 items-center px-2 text-label text-ink-2 disabled:opacity-60">Skip</button>}
      testId="welcome-page">
      <div key={step} className="flex flex-1 animate-rise flex-col" data-step={step}>
        <AuthHeading title={titles[step].title} caption={titles[step].caption} />

        {step === "look" ? (
          <div className="flex flex-col items-center gap-6">
            <PhotoPicker name={name || handle} avatar={{ ...(avatar ?? {}), seed: face }} size={112} onChange={setAvatar} />
            {typeof avatar?.photo === "string" ? null : (
              <div role="radiogroup" aria-label="Pick a face" className="grid grid-cols-6 gap-2">
                {seeds.map((seed, i) => (
                  <button key={seed} type="button" role="radio" aria-checked={face === seed} aria-label={`Face ${i + 1}`} onClick={() => setFace(seed)}
                    data-testid="onboarding-look" className={clsx("flex h-12 w-12 items-center justify-center rounded-pill transition-shadow duration-[120ms]", face === seed && "shadow-[0_0_0_2px_var(--ink)]")}>
                    <Avatar name={name || handle} avatar={{ seed }} size={42} />
                  </button>
                ))}
              </div>
            )}
            <label className="flex w-full flex-col gap-2">
              <span className="text-label text-ink-2">Your name</span>
              <input value={name} maxLength={40} autoComplete="name" onChange={(e) => setName(e.target.value)} data-testid="onboarding-name" className={inputClass} />
              <span className="text-caption text-ink-2">Shown on your profile. Your username stays @{handle}.</span>
            </label>
          </div>
        ) : step === "page" ? (
          <div className="flex flex-col items-center gap-6">
            <PhotoPicker name={name || handle} avatar={{ ...(avatar ?? {}), seed: handle, palette, mark: true }} kind={kind} size={112} onChange={setAvatar} label="Add a photo or logo" />
            {typeof avatar?.photo === "string" ? null : (
              <div role="radiogroup" aria-label="Colours of your mark, until you add a logo" className="grid grid-cols-6 gap-2">
                {LOOKS.map((l) => (
                  <button key={l.key} type="button" role="radio" aria-checked={look === l.key} aria-label={`Colours: ${l.key}`} onClick={() => setLook(l.key)}
                    data-testid="onboarding-look" className={clsx("flex h-12 w-12 items-center justify-center rounded-pill transition-shadow duration-[120ms]", look === l.key && "shadow-[0_0_0_2px_var(--ink)]")}>
                    <Avatar name={name || handle} avatar={{ seed: handle, palette: l.palette, mark: true }} size={42} />
                  </button>
                ))}
              </div>
            )}
            <label className="flex w-full flex-col gap-2">
              <span className="text-label text-ink-2">{kind === "artist" ? "Artist name" : "Name of your brand, festival or venue"}</span>
              <input value={name} maxLength={40} autoComplete="organization" onChange={(e) => setName(e.target.value)} data-testid="onboarding-name" className={inputClass} />
            </label>
            <label className="flex w-full flex-col gap-2">
              <span className="flex justify-between text-label text-ink-2"><span>One line about you</span><span className="nums font-mono text-[12px]">{bio.length}/160</span></span>
              <input value={bio} maxLength={160} onChange={(e) => setBio(e.target.value)} data-testid="onboarding-bio" className={inputClass} />
            </label>
          </div>
        ) : step === "first-drop" ? (
          <div className="flex flex-col gap-3" data-testid="onboarding-first-drop">
            {[
              ["1", "You ask", "Write the missing line, name the song, design the merch, film your moment."],
              ["2", "Fans make it and vote", "Share the link or the QR code. Entries come in, everyone votes."],
              ["3", "The winner is made real", "Sung live, printed or released, with everyone who helped credited."],
            ].map(([n, title, body]) => (
              <div key={n} className="flex items-start gap-4 rounded-field bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
                <span className="nums flex h-8 w-8 shrink-0 items-center justify-center rounded-pill bg-ink font-display text-label text-paper">{n}</span>
                <span><span className="block text-label">{title}</span><span className="block text-caption text-ink-2">{body}</span></span>
              </div>
            ))}
          </div>
        ) : step === "interests" ? (
          <fieldset>
            <legend className="sr-only">Interests</legend>
            <div className="flex flex-wrap gap-2">
              {INTERESTS.map((interest) => {
                const on = picked.includes(interest.key);
                return (
                  <button key={interest.key} type="button" role="checkbox" aria-checked={on} data-testid="interest-chip" data-interest={interest.key}
                    onClick={() => setPicked((cur) => (cur.includes(interest.key) ? cur.filter((k) => k !== interest.key) : [...cur, interest.key]))}
                    className={clsx("inline-flex h-11 items-center gap-1.5 rounded-pill px-4 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-surface" : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]")}>
                    {on ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}
                    {interest.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : step === "follow" ? (
          <FollowSuggestions userId={userId} />
        ) : (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-label text-ink-2">Your city</span>
              <input value={city} maxLength={80} autoComplete="address-level2" onChange={(e) => setCity(e.target.value)} data-testid="onboarding-city" className={inputClass} />
              <span className="text-caption text-ink-2">Never your address, and never shown on your profile.</span>
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-label text-ink-2">Your country</span>
              <select value={country} onChange={(e) => setCountry(e.target.value)} data-testid="onboarding-country" className={clsx(inputClass, "appearance-none")}>
                <option value="">Prefer not to say</option>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <label className="flex min-h-14 cursor-pointer items-start gap-4 rounded-field bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent-insights" className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-[var(--ink)]" />
              <span className="text-label">
                Share my country in anonymous Drop stats
                <span className="mt-1 block text-caption font-normal text-ink-2">Artists see totals by country, city and taste, never you. Off unless you tick it; change it any time in Settings. <Link href="/privacy" target="_blank" className={linkClass}>Privacy</Link></span>
              </span>
            </label>
          </div>
        )}

        {error ? <div className="mt-4"><InlineError>{error}</InlineError></div> : null}
        <div className="mt-auto pt-8">
          {step === "first-drop" ? (
            <div className="flex flex-col gap-2">
              <Button block loading={busy} onClick={onContinue} data-testid="onboarding-open-drop">Open your first Drop</Button>
              <button type="button" onClick={() => void finish({ city: null, consent: false })} disabled={busy} data-testid="onboarding-later"
                className="flex h-12 items-center justify-center text-label text-ink-2 underline decoration-line-2 underline-offset-4">Later</button>
            </div>
          ) : (
            <Button block loading={busy} onClick={onContinue} data-testid="onboarding-next">{step === "city" ? "Done" : "Continue"}</Button>
          )}
        </div>
      </div>
    </AuthPage>
  );
}

function FollowSuggestions({ userId }: { userId: string }) {
  const { toastError } = useToast();
  const toggle = useToggleFollow();
  const [override, setOverride] = useState<Record<string, boolean>>({});
  const suggestions = useQuery({
    queryKey: qk.profileTab(userId, "follow-suggestions"),
    staleTime: 60_000,
    queryFn: async (): Promise<{ people: Suggestion[]; following: string[] }> => {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("profiles").select(`${PROFILE_LITE}, followers_count`)
        .eq("is_test", false).eq("is_guest", false).neq("kind", "fan").neq("id", userId)
        .order("verified", { ascending: false }).order("followers_count", { ascending: false }).limit(8);
      if (error) throw error;
      const people = (data ?? []) as unknown as Suggestion[];
      const { data: rows } = await supabase.from("follows").select("followee_id").eq("follower_id", userId).in("followee_id", people.map((p) => p.id));
      return { people, following: (rows ?? []).map((r) => r.followee_id) };
    },
  });

  if (suggestions.isLoading) return <SkeletonRows rows={5} />;
  if (suggestions.isError || !suggestions.data) return <p className="text-body text-ink-2">Suggestions aren&rsquo;t loading right now. You can follow people from Discover later.</p>;

  return (
    <ul className="flex flex-col gap-2" data-testid="follow-suggestions">
      {suggestions.data.people.map((p) => {
        const on = override[p.id] ?? suggestions.data.following.includes(p.id);
        return (
          <li key={p.id} className="flex min-h-16 items-center gap-3 rounded-field bg-surface px-3 py-2 shadow-1">
            <Avatar name={p.display_name ?? p.handle} avatar={p.avatar} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label">{p.display_name ?? p.handle}</span>
              <span className="block truncate text-caption text-ink-2">@{p.handle}{p.demo_note ? " · demo profile" : ""}</span>
            </span>
            <button type="button" aria-pressed={on} data-testid="suggest-follow" disabled={toggle.isPending && toggle.variables === p.id}
              onClick={() => {
                setOverride((cur) => ({ ...cur, [p.id]: !on }));
                toggle.mutate(p.id, {
                  onSuccess: (r) => setOverride((cur) => ({ ...cur, [p.id]: r.following })),
                  onError: (e) => { setOverride((cur) => ({ ...cur, [p.id]: on })); toastError(e); },
                });
              }}
              className={clsx("flex h-11 shrink-0 items-center gap-1.5 rounded-pill px-4 text-chip font-semibold active:scale-[0.97]", on ? "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]" : "bg-ink text-surface")}>
              {on ? <Check size={16} strokeWidth={2.5} aria-hidden /> : <Plus size={16} strokeWidth={2.5} aria-hidden />}
              {on ? "Following" : "Follow"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
