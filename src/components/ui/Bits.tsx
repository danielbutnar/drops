import clsx from "clsx";
import { BadgeCheck, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import type { AvatarParams } from "@/lib/types";

/** Stable 0..359 hue from any string (avatars are generated, never uploaded). */
function hueOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

/** Generated avatar: a saturated two-stop disc with the initial. Content, so colour is allowed. */
export function Avatar({ name, avatar, size = 36, className }: { name: string; avatar?: AvatarParams | null; size?: number; className?: string }) {
  const seed = typeof avatar?.seed === "string" && avatar.seed !== "" ? avatar.seed : name;
  const hue = hueOf(seed);
  const initial = (name.trim()[0] ?? "d").toUpperCase();
  // Generated params may carry a palette (seed accounts): darkest-to-accent gradient, the light
  // stop as the glow; the initial keeps a shadow so it reads on any stop.
  const palette = Array.isArray(avatar?.palette) ? avatar.palette.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) : [];
  const background = palette.length >= 2
    ? `radial-gradient(70% 60% at 75% 20%, ${palette[1]}AA 0%, transparent 70%), linear-gradient(160deg, ${palette[0]}, ${palette[2] ?? palette[1]})`
    : `linear-gradient(160deg, hsl(${hue} 82% 42%), hsl(${(hue + 48) % 360} 88% 34%))`;
  return (
    <span aria-hidden className={clsx("inline-flex shrink-0 items-center justify-center rounded-pill font-serif font-semibold text-cream", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background, textShadow: "0 1px 2px rgba(20,16,12,.55)" }}>
      {initial}
    </span>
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

/** Every view says where its numbers come from (DESIGN rule 8). */
export function SourceBadge({ live }: { live: boolean }) {
  return live ? (
    <span data-testid="source-badge" data-source="live" className="inline-flex h-[30px] items-center gap-2 rounded-pill bg-surface px-3 text-chip shadow-[inset_0_0_0_1.5px_var(--line)]">
      <span aria-hidden className="h-2 w-2 animate-live rounded-pill bg-seal" />
      Live &middot; real people
    </span>
  ) : (
    <span data-testid="source-badge" data-source="demo" className="inline-flex h-[30px] items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip text-ink-2">
      <FlaskConical size={14} strokeWidth={1.75} aria-hidden />
      Demo data
    </span>
  );
}

/** Segmented control: sunken track, active = surface pill. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; testId?: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-pill bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} data-testid={o.testId} onClick={() => onChange(o.value)}
          className={clsx("h-9 flex-1 rounded-pill text-chip transition-colors duration-[180ms]", value === o.value ? "bg-surface text-ink shadow-1" : "text-ink-2")}>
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
