import clsx from "clsx";
import { BadgeCheck, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { avatarPalette, avatarPhotoUrl, faceBackground, illustratedFace, initialsOf, isLight } from "@/components/ui/avatarArt";
import type { AvatarParams } from "@/lib/types";

/**
 * Every account has a picture (PRODUCT_MODEL §2): the uploaded photo, else a designed mark for
 * organisers (initials in the display face on their palette, with a ring), else an illustrated
 * face generated from the seed (src/components/ui/avatarArt.ts). Never a bare initial.
 * `kind` is optional: organisers are also recognised by avatar.mark.
 */
export function Avatar({ name, avatar, size = 36, kind, className }: { name: string; avatar?: AvatarParams | null; size?: number; kind?: string | null; className?: string }) {
  const seed = typeof avatar?.seed === "string" && avatar.seed !== "" ? avatar.seed : name;
  const photo = avatarPhotoUrl(avatar);
  const palette = avatarPalette(avatar);
  const organiser = avatar?.mark === true || (typeof kind === "string" && kind !== "fan");
  if (organiser && palette.length >= 2) {
    const [base, second] = palette;
    const ink = isLight(base) ? "#0B0B0F" : "#F7F5F0";
    const initials = initialsOf(name);
    return (
      <span aria-hidden data-avatar="mark" className={clsx("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill font-display font-black uppercase leading-none", className)}
        style={{
          width: size, height: size, color: ink,
          fontSize: Math.round(size * (initials.length > 1 ? 0.4 : 0.5)), letterSpacing: initials.length > 1 ? "-0.02em" : undefined,
          background: photo ? `center / cover no-repeat url("${photo}"), ${base}` : `radial-gradient(80% 70% at 80% 10%, ${second}55 0%, transparent 70%), ${base}`,
          boxShadow: "inset 0 0 0 1px var(--line-2)", // a neutral hairline: the mark itself carries the colour
        }}>
        {photo ? null : initials}
      </span>
    );
  }
  const face = illustratedFace(seed);
  const layers = photo ? `center / cover no-repeat url("${photo}"), center / cover no-repeat url("${face}"), ${faceBackground(seed)}` : `center / cover no-repeat url("${face}"), ${faceBackground(seed)}`;
  return (
    <span aria-hidden data-avatar={photo ? "photo" : "face"} className={clsx("inline-flex shrink-0 overflow-hidden rounded-pill", className)}
      style={{ width: size, height: size, background: layers }} />
  );
}

export function VerifiedTick({ className }: { className?: string }) {
  return <BadgeCheck size={16} strokeWidth={2} className={clsx("shrink-0 text-ink", className)} aria-label="Verified" />;
}

type ChipTone = "neutral" | "ok" | "warn" | "art" | "outline";
const chipTones: Record<ChipTone, string> = {
  neutral: "bg-sunken text-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  art: "bg-art-chip text-cream",
  outline: "text-ink shadow-[inset_0_0_0_1.5px_var(--line)]",
};

/** 30 px pill. Feedback tones always come with an icon (never colour alone). */
export function Chip({ tone = "neutral", icon, children, className, testId }: { tone?: ChipTone; icon?: ReactNode; children: ReactNode; className?: string; testId?: string }) {
  return (
    <span data-testid={testId} className={clsx("inline-flex h-[30px] items-center gap-1.5 rounded-pill px-3 text-chip", chipTones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** On a card: every number on this Drop is from real people (PRODUCT_MODEL §3.5, §6.7). */
export function RealPeopleChip({ className }: { className?: string }) {
  return (
    <span data-testid="real-people" className={clsx("inline-flex h-[30px] shrink-0 items-center gap-[7px] whitespace-nowrap rounded-pill bg-surface px-3 text-[0.8125rem] font-bold leading-4 text-ink shadow-[inset_0_0_0_1.5px_var(--line)]", className)}>
      <span aria-hidden className="h-2 w-2 rounded-pill bg-ink-2" />
      Real people
    </span>
  );
}

/** Every view says where its numbers come from (DESIGN rule 8). */
export function SourceBadge({ live }: { live: boolean }) {
  return live ? (
    <span data-testid="source-badge" data-source="live" className="inline-flex h-[30px] items-center gap-2 rounded-pill bg-surface px-3 text-chip shadow-[inset_0_0_0_1.5px_var(--line)]">
      <span aria-hidden className="h-2 w-2 rounded-pill bg-ink-2" />
      Real people
    </span>
  ) : (
    <span data-testid="source-badge" data-source="demo" className="inline-flex h-[30px] items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip text-ink-2">
      <FlaskConical size={14} strokeWidth={1.75} aria-hidden />
      Demo data
    </span>
  );
}

/** Segmented control: sunken track, active = surface pill. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; testId?: string; disabled?: boolean }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-pill bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} data-testid={o.testId} disabled={o.disabled} onClick={() => onChange(o.value)}
          className={clsx("h-9 flex-1 rounded-pill text-chip transition-colors duration-[180ms] disabled:cursor-not-allowed disabled:opacity-40", value === o.value ? "bg-surface text-ink shadow-1" : "text-ink-2")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Underline tabs (profile, feed). */
export function UnderlineTabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; testId?: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-5 overflow-x-auto border-b border-line px-gutter">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} data-testid={o.testId} onClick={() => onChange(o.value)}
          className={clsx("-mb-px h-11 shrink-0 border-b-2 text-label", value === o.value ? "border-ink text-ink" : "border-transparent font-medium text-ink-2")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat("en");

/** "–" until a number is really there; never NaN or undefined on screen. */
export function formatCount(value: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "–";
  return opts.compact && value >= 10_000 ? compact.format(value) : plain.format(value);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
/** "3 min ago" from an ISO string, relative to `now` (pass a ticking clock from useNow). */
export function timeAgo(iso: string, now: number): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86_400), "day");
}
