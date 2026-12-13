"use client";

/**
 * The beat disc at the bottom of a feed card's rail (TikTok's "use this sound", QUICK_WINS #4):
 * a 40 px record in the Drop's colours that spins while this card's sound plays (still under
 * reduced motion). Tapping it opens the Drop's create sheet: a remix of this entry, or a new entry.
 * The sound belongs to the Drop, so whatever the fan makes there plays over the same beat, and the
 * card's sound line credits it.
 */
import clsx from "clsx";
import Link from "next/link";
import { isEntriesLocked } from "@/drops/clarity";
import type { FeedItem } from "@/lib/api/feed";
import { useNow } from "@/lib/useNow";
import { useCardPlayable, useCardSoundScope, useSoundState } from "@/sound/CardSound";

export function SoundDisc({ item }: { item: FeedItem }) {
  const scope = useCardSoundScope();
  const drop = item.drop;
  const playable = useCardPlayable(drop, scope?.showsVideo ?? false);
  const sound = useSoundState();
  const now = useNow(60_000);
  if (!playable) return null;
  const entry = item.kind === "entry" || item.kind === "chain" ? item.entry : null;
  const open = drop.status === "live" && drop.phase === "open" && !isEntriesLocked(drop.entries_lock_at, now);
  const href = !open ? `/d/${drop.id}` : entry && drop.rules.remix_allowed ? `/d/${drop.id}?remix=${entry.id}` : `/d/${drop.id}?enter=1`;
  const playing = scope !== null && sound.activeId === scope.id && sound.status === "playing" && sound.on && !sound.muted;
  const palette = Array.isArray(drop.cover?.palette) ? (drop.cover.palette as unknown[]).map(String) : [];
  const label = palette[1] ?? "#FFD166";
  const verb = playable.kind === "beat" ? "beat" : "sound";
  return (
    <div className="pointer-events-auto mt-3 flex flex-col items-center max-lg:[@container(max-height:712px)]:mt-2">
      <Link href={href} data-testid="sound-disc" data-playing={playing || undefined}
        aria-label={open ? `Use this ${verb}: ${playable.credit}` : `${playable.credit}: see the Drop`} title={playable.credit}
        className="relative grid size-10 place-items-center rounded-full shadow-art ring-2 ring-cream/80">
        <span aria-hidden className={clsx("absolute inset-0 rounded-full [animation-duration:3.2s]", playing && "motion-safe:animate-spin")}
          style={{ background: "repeating-radial-gradient(circle at 50% 50%, #17130f 0 2px, #2a241d 2px 3px)" }}>
          <span className="absolute inset-[30%] rounded-full" style={{ background: `conic-gradient(from 0deg, ${label}, ${palette[2] ?? "#7A5CFF"}, ${label})` }} />
          <span className="absolute inset-[46%] rounded-full bg-ink" />
        </span>
      </Link>
      <span className="mt-1 rounded-pill bg-art-chip px-2 py-0.5 text-[11px] font-semibold leading-4 text-cream max-lg:[@container(max-height:712px)]:hidden lg:[@container(max-height:660px)]:hidden">
        {open ? `Use ${verb}` : "Sound"}
      </span>
    </div>
  );
}
