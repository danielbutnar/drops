"use client";

/**
 * The pick on site: the fan's act lit on the festival's real objects, the NIBIRU pink lattice globe
 * or the entrance sign, rendered by the design type's stage on the shared three.js engine (the same
 * engine as merch). View mode powers the face on (instant under reduced motion); without WebGL the
 * stage shows its own flat art. On a demo concept a fans'-vote chip sits on every 3D view.
 */
import { useMemo } from "react";
import { configSchema as designConfigSchema, lookEntry, PINK_GLOBE, type DesignEntry } from "@/drops/types/design/model";
import { DesignStage } from "@/drops/types/design/stage";
import { PRINT_INKS, printOf, slotParts, type LineupConfig, type Poster } from "./model";

export type SiteObject = "globe" | "sign";

export function OnSite({ config, artist, poster, object, demo, className }: {
  config: LineupConfig; artist: string; poster: Poster; object: SiteObject; demo: boolean; className?: string;
}) {
  const text = artist.trim().slice(0, 24) || "Your pick";
  const dc = useMemo(() => designConfigSchema.parse({
    object: object === "globe" ? "Lattice globe" : "Entrance sign", model: object, locked: { text, aspect: "5:1" },
  }), [object, text]);
  const print = printOf(poster.style);
  const design = useMemo<DesignEntry>(() => {
    const base = lookEntry(PINK_GLOBE);
    if (object === "globe") return base; // The real installation keeps its real pink: nothing of ours recolours it.
    const k = PRINT_INKS[print];
    return { ...base, colors: { background: k.bg1, primary: k.ink, accent: k.accent, glow: k.accent, gradient: null } };
  }, [object, print]);
  const { day, time } = slotParts(config.slot);
  const plaque = [`${day} ${time.split(/[–-]/)[0] ?? ""}`.trim(), config.stage].filter(Boolean).join(" · ") || "The fans' pick";
  return (
    <DesignStage drop={{ config: dc }} design={design} name={plaque} mode="view" className={className ?? "h-full w-full"}>
      {demo ? (
        <span data-testid="lineup-vote-mark" className="absolute bottom-3 left-3 rounded-tag bg-art-chip px-2 py-1 text-micro uppercase text-cream">
          Fans&rsquo; vote · not a booking
        </span>
      ) : null}
    </DesignStage>
  );
}
