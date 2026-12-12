"use client";

/**
 * A design on its real object (the lattice globe, the entrance sign) in 3D on the projector, through
 * the design type's public mountDesign API (src/drops/types/design/mount.ts; the stage never touches
 * the engine). At night, powered on, the fan's name on the plaque, and turning: the camera eases from
 * shot to shot on its own, so the finalists and the winner move on the big screen with nobody at the
 * laptop. The 2D art shows underneath until the 3D is ready, and stays when there is no WebGL or the
 * GPU drops the context. Reduced motion: one still shot.
 */
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { DesignView, ShotKey } from "@/drops/types/design/mount";
import type { DesignConfig, DesignEntry } from "@/drops/types/design/model";
import { GlobeAtNight, SignAtDusk } from "@/drops/types/design/sign";

/** The 2D art of a design on its object. */
export function DesignFlat({ config, design, className }: { config: DesignConfig; design: DesignEntry; className?: string }) {
  const Art = config.model === "globe" ? GlobeAtNight : SignAtDusk;
  return <Art design={design} text={config.locked.text} aspect={config.locked.aspect} className={className} />;
}

/** Camera tours: a card sways between the hero and the side; the winner gets the whole walk round. */
const TOURS: Record<"card" | "hero", { shots: ShotKey[]; ease: number; hold: number }> = {
  card: { shots: ["hero", "side"], ease: 5200, hold: 1400 },
  hero: { shots: ["hero", "side", "drone", "close", "hero", "far"], ease: 5600, hold: 1800 },
};

export function Design3D({ config, design, name, tour, delay = 0, className }: {
  config: DesignConfig;
  design: DesignEntry;
  /** The fan's name for the design, on the plaque. */
  name: string;
  tour: "card" | "hero";
  /** Staggers the cards so three objects never turn in step. */
  delay?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<DesignView | null>(null);
  const latest = useRef({ design, name });
  const [live, setLive] = useState(false);
  useEffect(() => { latest.current = { design, name }; });

  const { model } = config;
  const { text, aspect } = config.locked;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let dead = false;
    let timer = 0;
    void import("@/drops/types/design/mount")
      .then(({ mountDesign }) => mountDesign(el, {
        model, design: latest.current.design, text, aspect, time: "night", shot: "hero", spring: true,
        label: `${latest.current.name || text}: the design in 3D`,
        onLost: () => { if (!dead) setLive(false); },
      }))
      .then((made) => {
        if (dead) { made?.dispose(); return; }
        if (!made) return;
        view.current = made;
        made.setName(latest.current.name);
        made.powerOn();
        setLive(true);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const { shots, ease, hold } = TOURS[tour];
        let i = 0;
        const step = () => {
          i = (i + 1) % shots.length;
          made.shot(shots[i], ease);
          timer = window.setTimeout(step, ease + hold);
        };
        timer = window.setTimeout(step, delay + hold);
      })
      .catch(() => { if (!dead) setLive(false); });
    return () => {
      dead = true;
      window.clearTimeout(timer);
      view.current?.dispose();
      view.current = null;
    };
  }, [model, text, aspect, tour, delay]);

  const sig = JSON.stringify(design);
  useEffect(() => { view.current?.setDesign(latest.current.design); }, [sig, live]);
  useEffect(() => { view.current?.setName(name); }, [name, live]);

  return (
    <div ref={box} data-testid="stage-design-3d" data-live={live} className={clsx("relative h-full w-full overflow-hidden", className)}>
      <div aria-hidden className={clsx("absolute inset-0 transition-opacity duration-700", live && "opacity-0")}>
        <DesignFlat config={config} design={design} className="h-full w-full" />
      </div>
    </div>
  );
}
