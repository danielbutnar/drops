"use client";

import clsx from "clsx";
import { Check, GitFork, Heart, Sparkles } from "lucide-react";
import Link from "next/link";
import { artProps, demoScenario, isDemoConcept, langOf } from "@/components/social/social-utils";
import { FAN_SIZE, REAL_SIZE, Rhythm, sleeveStyle, sourceOf, tierOf } from "@/components/social/sleeve";
import { Avatar, formatCount } from "@/components/ui/Bits";
import { muteHex } from "@/components/ui/avatarArt";
import { Skeleton } from "@/components/ui/States";
import { entryText, parseEntry, typedDrop } from "@/drops/registry";
import { momentClock, type ChoiceConfig } from "@/drops/types/choice/model";
import type { DesignConfig, DesignEntry } from "@/drops/types/design/model";
import { GlobeAtNight, SignAtDusk } from "@/drops/types/design/sign";
import { FitOrHide, StageLayer } from "@/drops/types/line/views";
import type { LineConfig, LineEntry } from "@/drops/types/line/model";
import type { LineupConfig, LineupEntry } from "@/drops/types/lineup/model";
import { PosterArt } from "@/drops/types/lineup/poster";
import { FlatLay } from "@/drops/types/merch/flat";
import { primarySide } from "@/drops/types/merch/garment";
import type { MerchEntry } from "@/drops/types/merch/model";
import { hash, syllabify } from "@/drops/types/shared/text";
import { CoverArt } from "@/drops/types/song_title/cover";
import type { SongEntry } from "@/drops/types/song_title/model";
import type { EntryWithDrop } from "@/lib/api/feed";
import { useWordClamp } from "@/lib/useWordClamp";

const ON_ART = "text-cream [text-shadow:0_1px_6px_rgba(9,9,11,0.6)]";
const ITEM = "w-full shrink-0 px-3.5 @max-[210px]:px-2.5"; // a FitOrHide child: shown whole or not at all
const LINES = "[--lines:4] line-clamp-4 @max-[210px]:[--lines:3] @max-[210px]:line-clamp-3";
export const WALL = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(228px,1fr))] sm:gap-4 lg:gap-5";

function Words({ text, lang, className }: { text: string; lang?: string; className: string }) {
  const { ref, shown, clamped } = useWordClamp<HTMLParagraphElement>(text);
  return (
    <p ref={ref} data-slot="words" lang={lang} title={clamped ? text : undefined}
      className={clsx("pt-[0.06em] text-cream text-pretty [overflow-wrap:break-word]", className)}>„{shown}”</p>
  );
}

/** The design on its object, still: the globe at night for globe Drops, else the sign at dusk (as the type's own Preview). */
function DesignPicture({ config, design }: { config: DesignConfig; design: DesignEntry }) {
  const Art = config.model === "globe" ? GlobeAtNight : SignAtDusk;
  return <Art design={design} text={config.locked.text} aspect={config.locked.aspect} animate={false} className="h-full w-full" />;
}

export function SleeveTile({ entry }: { entry: EntryWithDrop }) {
  const { drop, author } = entry;
  const typed = typedDrop(drop);
  const payload = typed ? parseEntry(typed.type, entry.payload) : null;
  const text = entryText(drop.type, entry.payload);
  const real = drop.status === "made_real" && drop.winner_entry_id === entry.id;
  const demo = isDemoConcept(drop.owner);
  // a seeded made-real result staged for the demo: said on the winning tile (Q23)
  const scenario = real ? demoScenario(drop) : null;
  const line = drop.type === "line" && typed && payload ? { c: typed.drop.config as LineConfig, p: payload as LineEntry } : null;
  const kind = line ? (line.c.mode === "script" ? "script" : "lyric")
    : !typed || !payload ? "text"
    : drop.type === "song_title" ? "song" : drop.type === "lineup" ? "lineup" : drop.type === "design" ? "design"
    : drop.type === "merch" ? "merch" : drop.type === "choice" ? "choice" : "text";
  const lang = langOf(text, line?.c.language);
  const tier = tierOf(text);
  // pb: the serif's glyphs run ~0.1em below a 1.12 line box; the padding keeps the last line's descenders inside the clamp box
  const voice = real ? clsx("font-voice font-normal italic leading-[1.12] pb-[0.1em] tracking-[-0.005em] [font-synthesis:none]", REAL_SIZE[tier])
    : clsx("font-sans font-semibold leading-[1.2] tracking-[-0.012em]", FAN_SIZE[tier]);
  const who = kind === "script" && line?.c.episode ? line.c.episode : drop.owner.display_name;
  const syl = kind === "lyric" || kind === "text" ? syllabify(text, line?.c.language ?? lang ?? "en") : [];
  const bpm = line ? (line.c.audio ? Math.round(line.c.audio.bpm) : line.c.bpm) : null;
  const section = line?.c.section.replace(/^your line over the /i, "").replace(/^hook$/i, "Hook") ?? "";
  const before = line && kind === "lyric" ? line.c.lines_before.map((l) => l.trim()).filter(Boolean).at(-1) : undefined;

  return (
    <Link href={`/e/${entry.id}`} data-testid="entry-tile" data-entry-id={entry.id} data-real={real ? "" : undefined} {...artProps(drop)}
      // the sleeve + band 2 are the entry's own picture: no owner photo or type motif drawn under them
      // (the same photo on every card of a Drop would make its entries look alike; the source band shows it)
      data-art-photo={undefined} style={sleeveStyle(hash(entry.id))}
      className="art before:hidden @container grid aspect-[4/5] grid-rows-[auto_minmax(0,1fr)_auto_auto] rounded-card shadow-[0_0_0_1px_var(--line),0_18px_40px_rgba(0,0,0,0.35)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_var(--line-2),0_24px_48px_rgba(0,0,0,0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      {/* 1 · source: the owner's photo + the song in the owner's voice (serif) + who; "Demo" is a quiet word, never a chip */}
      <div data-slot="tile-src" className="flex h-[42px] min-w-0 items-center gap-2 px-3 pt-3 @max-[210px]:h-[34px] @max-[210px]:gap-1.5 @max-[210px]:px-2.5 @max-[210px]:pt-2.5">
        <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} kind={drop.owner.kind} size={22} />
        <span className={clsx("min-w-0 flex-1 truncate text-[12px] leading-5", ON_ART)}>
          {/* a phone tile has room for one name: the owner's comes first (Q28), the song after it */}
          <span className="hidden font-semibold @max-[210px]:inline">{drop.owner.display_name}<span className="font-normal"> · </span></span>
          <span className="font-voice text-[17px] [font-synthesis:none] @max-[210px]:text-[15px]">{sourceOf(drop)}</span>
          <span className="@max-[210px]:hidden"> · {who}</span>
        </span>
        {demo ? <span className={clsx("shrink-0 text-[10px] font-bold uppercase tracking-[0.09em] @max-[210px]:text-[9px]", ON_ART)}>Demo</span>
          : scenario ? <span title={scenario} className={clsx("shrink-0 text-[10px] font-bold uppercase tracking-[0.09em] @max-[210px]:text-[9px]", ON_ART)}>Demo<span className="@max-[210px]:hidden"> scenario</span><span className="sr-only">: {scenario}</span></span> : null}
      </div>

      {/* 2 · picture: shrinks first, but on phone tiles (<= 210 px) it keeps 30% of the card (--pic-min, read by
          the word clamp) so a long title or a made-real chip never squeezes the cover, poster or garment away.
          FitOrHide shows each item whole or not at all (never cut). */}
      <div data-slot="tile-pic" className="relative min-h-0 overflow-hidden [--pic-min:0] @max-[210px]:[--pic-min:0.3]">
        {kind === "song" ? (
          <div aria-hidden className="flex h-full items-center justify-center pt-2">
            <CoverArt cover={{ ...(payload as SongEntry).cover, palette: (payload as SongEntry).cover.palette.map((h) => muteHex(h)) }} title={(payload as SongEntry).title} showText={false}
              className="aspect-square h-full max-w-full rounded-[10px] shadow-[0_12px_28px_rgba(0,0,0,0.45),0_0_0_1px_rgba(244,241,234,0.08)]" />
          </div>
        ) : kind === "lineup" ? (
          // not `compact`: its 1.25x headliner overruns the poster's own fit (a grotesk "ZORMAR" broke mid-word at 1280)
          <div aria-hidden data-layout-ignore className="flex h-full items-center justify-center pt-2">
            <div className="aspect-[4/5] h-full max-w-full overflow-hidden rounded-[8px] shadow-[0_12px_28px_rgba(0,0,0,0.45),0_0_0_1px_rgba(244,241,234,0.08)]">
              <PosterArt config={typed!.drop.config as LineupConfig} poster={{ ...(payload as LineupEntry).poster, palette: (payload as LineupEntry).poster.palette.map((h) => muteHex(h)) }} artist={(payload as LineupEntry).artist} demo={demo} className="h-full w-full" />
            </div>
          </div>
        ) : kind === "design" ? (
          // the fan's design on its object (the sign at dusk, or the globe at night): the design itself is the picture
          <div aria-hidden className="flex h-full items-center justify-center px-3.5 pt-2 @max-[210px]:px-2.5">
            <div className="h-full w-full overflow-hidden rounded-[10px] shadow-[0_12px_28px_rgba(0,0,0,0.45),0_0_0_1px_rgba(244,241,234,0.08)]">
              <DesignPicture config={typed!.drop.config as DesignConfig} design={payload as DesignEntry} />
            </div>
          </div>
        ) : kind === "merch" ? (
          // the fan's garment pressed flat, the printed side only (front + back side by side made the print too small to read)
          <div aria-hidden className="flex h-full items-center justify-center px-3.5 pt-2 @max-[210px]:px-2.5">
            <div className="relative h-full w-full overflow-hidden rounded-[10px] bg-paper shadow-[0_12px_28px_rgba(0,0,0,0.45),0_0_0_1px_rgba(244,241,234,0.08)]">
              <FlatLay entry={payload as MerchEntry} sides={[primarySide(payload as MerchEntry)]} className="absolute inset-0 h-full w-full" />
            </div>
          </div>
        ) : kind === "choice" ? (
          // the club's big screen at the moment of the call, lit from this entry's own seed
          <div className="relative mx-3.5 mt-2.5 h-[calc(100%-0.625rem)] overflow-hidden rounded-[8px] bg-[rgba(9,9,11,0.35)] shadow-[0_12px_28px_rgba(0,0,0,0.45),0_0_0_1px_rgba(244,241,234,0.08)] @max-[210px]:mx-2.5">
            <StageLayer seed={hash(entry.id)} />
            <FitOrHide className="relative h-full justify-center py-3 @max-[210px]:py-1.5">
              <p className={clsx(ITEM, "truncate text-center font-voice text-[clamp(30px,22cqw,64px)] leading-none [font-synthesis:none]", ON_ART)}>{momentClock((typed!.drop.config as ChoiceConfig).moment) ?? "The call"}</p>
              <p className={clsx(ITEM, "truncate text-center text-[11px] font-semibold leading-4 @max-[210px]:hidden", ON_ART)}>{(typed!.drop.config as ChoiceConfig).moment}</p>
            </FitOrHide>
          </div>
        ) : kind === "script" ? (
          <div className="relative mx-3.5 mt-2.5 h-[calc(100%-0.625rem)] overflow-hidden rounded-[8px] bg-[linear-gradient(180deg,transparent,rgba(9,9,11,0.35))] shadow-[inset_0_10px_0_var(--paper),inset_0_-10px_0_var(--paper)] @max-[210px]:mx-2.5">
            <span aria-hidden className="absolute right-[16%] top-[22%] aspect-square w-[11%] rounded-pill bg-cream opacity-90 shadow-[0_0_24px_6px_rgba(244,241,234,0.18)]" />
            <FitOrHide className="h-full py-3.5">
              {line?.c.cue.line ? <p className="w-full shrink-0 px-2.5 text-center text-[12px] leading-4 text-cream line-clamp-2 @max-[210px]:hidden"><b className="text-[10.5px] font-bold uppercase tracking-[0.04em]">{line.c.cue.character}:</b> {line.c.cue.line}</p> : null}
            </FitOrHide>
          </div>
        ) : (
          <FitOrHide className="h-full gap-1.5 pt-2.5 @max-[210px]:pt-2">
            <div className={ITEM}><Rhythm syllables={syl} className="h-[clamp(26px,19cqw,56px)] w-auto max-w-full text-cream/55" /></div>
            {kind === "lyric" ? <p className={clsx(ITEM, "truncate text-[11px] font-semibold leading-4 tracking-[0.02em] @max-[210px]:hidden", ON_ART)}>{syl.length} syllables{bpm ? ` · ${bpm} BPM` : ""}{section ? ` · ${section}` : ""}</p> : null}
          </FitOrHide>
        )}
      </div>

      {/* 3 · the fan's words: the hero. G1: made real = gold eyebrow chip + serif italic */}
      <div data-slot="tile-say" className={clsx("flex min-w-0 flex-col gap-1 px-3.5 pb-3 pt-2.5 @max-[210px]:px-2.5 @max-[210px]:pb-2.5 @max-[210px]:pt-2", kind === "script" && "items-center text-center")}>
        {real || kind === "script" ? (
          <div className="flex min-w-0 max-w-full items-center gap-1.5">
            {real ? <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-pill bg-win pl-1.5 pr-2 text-[11px] font-bold leading-none text-win-ink"><Check size={12} strokeWidth={3} aria-hidden />Made real</span> : null}
            {kind === "script" ? <span className={clsx("min-w-0 truncate text-[11px] font-semibold", ON_ART)}><span className="uppercase tracking-[0.04em]">{line?.c.character}</span>{line?.p.delivery ? ` · ${line.p.delivery}` : ""}</span> : null}
          </div>
        ) : null}
        {before ? <span className={clsx("truncate text-[12.5px] leading-[17px] @max-[210px]:hidden", ON_ART)}>{before}</span> : null}
        {kind === "lineup" ? (
          <>
            <span className="sr-only">Pick: {(payload as LineupEntry).artist}. </span>
            <Words text={(payload as LineupEntry).reason || (payload as LineupEntry).artist} lang={lang}
              className={real ? "font-voice font-normal italic text-[15px] leading-[1.25] [font-synthesis:none] [--lines:3] line-clamp-3" : "font-sans font-medium text-[13.5px] leading-[19px] [--lines:3] line-clamp-3 @max-[210px]:text-[12.5px] @max-[210px]:leading-[17px] @max-[210px]:[--lines:2] @max-[210px]:line-clamp-2"} />
          </>
        ) : (
          <Words text={text} lang={lang} className={clsx(voice, kind === "song" || kind === "design" || kind === "merch" || kind === "choice" ? "[--lines:2] line-clamp-2" : LINES)} />
        )}
      </div>

      {/* 4 · who + love: its own dark band, one baseline in every column */}
      <div data-slot="tile-foot" className="flex h-11 min-w-0 items-center gap-2 bg-[rgba(9,9,11,0.58)] px-3 shadow-[inset_0_1px_0_rgba(244,241,234,0.08)] @max-[210px]:h-[38px] @max-[210px]:gap-1.5 @max-[210px]:px-2.5">
        <Avatar name={author.display_name} avatar={author.avatar} size={22} />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink @max-[210px]:text-[11.5px]">@{author.handle}</span>
        {entry.ai_assisted ? <span title="AI-assisted" className="inline-flex size-5 shrink-0 items-center justify-center rounded-pill text-ai shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ai)_45%,transparent)]"><Sparkles size={11} aria-hidden /><span className="sr-only">AI-assisted</span></span> : null}
        {entry.generation > 0 ? <span title="Remix" className="inline-flex size-5 shrink-0 items-center justify-center rounded-pill text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)] @max-[210px]:hidden"><GitFork size={11} aria-hidden /><span className="sr-only">Remix</span></span> : null}
        <span className="nums inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-ink"><Heart size={13} aria-hidden className="text-ink-2" />{formatCount(entry.likes_count, { compact: true })}<span className="sr-only"> likes</span></span>
      </div>
    </Link>
  );
}

export function SleeveWallSkeleton() {
  return (
    <div role="status" aria-label="Loading" className={WALL}>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="aspect-[4/5] rounded-card" />)}
    </div>
  );
}
