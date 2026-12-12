"use client";

/**
 * The design on its real object in 3D (the lattice globe, the entrance sign), with the studio's
 * chrome: what stays locked, dusk or night, the camera shots, a drag hint and a note toast. The 2D
 * art shows underneath until the 3D is ready and stays if there is no WebGL.
 */
import clsx from "clsx";
import { Lock } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOOK } from "@/drops/types/shared/stage3d";
import { MODELS, type DesignConfig, type DesignEntry } from "./model";
import { mountDesign, type DesignView } from "./mount";
import { SHOT_KEYS, shotLabel } from "./scene";
import { GlobeAtNight, SignAtDusk } from "./sign";
import { studio, useStudio } from "./studio";

const GLASS = "bg-glass backdrop-blur-md";

export function DesignStage({ drop, design, name, mode = "studio", className, children }: {
  drop: { config: DesignConfig };
  design: DesignEntry;
  /** The fan's name for the design, on the plaque. */
  name?: string;
  mode?: "studio" | "view";
  className?: string;
  /** Captions laid over the stage (they never take the pointer). */
  children?: ReactNode;
}) {
  const { config } = drop;
  const model = config.model;
  const text = config.locked.text;
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<DesignView | null>(null);
  const designRef = useRef(design);
  const nameRef = useRef(name ?? "");
  const [state, setState] = useState<"loading" | "3d" | "flat">("loading");
  const [touched, setTouched] = useState(false);
  const [calls, setCalls] = useState<number | null>(null);
  const s = useStudio();
  useEffect(() => { designRef.current = design; nameRef.current = name ?? ""; });

  useEffect(() => {
    if (mode === "studio") studio.reset();
    let dead = false;
    let v: DesignView | null = null;
    const el = box.current;
    if (!el) return;
    const st = mode === "studio" ? studio.get() : { shot: "hero" as const, time: "night" as const };
    mountDesign(el, {
      model, design: designRef.current, text, aspect: config.locked.aspect, time: st.time, shot: st.shot,
      spring: window.matchMedia("(pointer: coarse)").matches,
      label: `${text} ${MODELS[model].label.toLowerCase()} in 3D: drag to turn it`,
      onTouched: () => setTouched(true),
      onLost: () => { if (!dead) setState("flat"); },
    }).then((made) => {
      if (dead) { made?.dispose(); return; }
      if (!made) { setState("flat"); return; }
      v = made; view.current = made;
      made.setName(nameRef.current);
      setState("3d");
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!dead) setCalls(made.calls()); }));
      if (mode === "view") made.powerOn();
    }).catch(() => { if (!dead) setState("flat"); });
    return () => { dead = true; v?.dispose(); view.current = null; };
  }, [model, text, config.locked.aspect, mode]);

  const sig = JSON.stringify(design);
  useEffect(() => { view.current?.setDesign(designRef.current); }, [sig, state]);
  useEffect(() => { view.current?.setName(name ?? ""); }, [name, state]);
  useEffect(() => { if (mode === "studio") view.current?.shot(s.shot); }, [s.shot, s.shotSeq, mode]);
  useEffect(() => { if (mode === "studio") view.current?.setTime(s.time); }, [s.time, mode]);
  // A note fades after 2.4 s.
  useEffect(() => {
    if (!s.note) return;
    const t = window.setTimeout(() => { if (studio.get().note === s.note) studio.set({ note: null }); }, 2400);
    return () => window.clearTimeout(t);
  }, [s.note, s.noteSeq]);

  const live = state === "3d";
  const viewTime = useViewTime(mode, view);
  const time = mode === "studio" ? s.time : viewTime.time;
  const setTime = mode === "studio" ? (t: "dusk" | "night") => studio.set({ time: t }) : viewTime.set;
  const Flat = model === "globe" ? GlobeAtNight : SignAtDusk;

  return (
    <div data-testid="design-3d" data-mode={state} data-calls={calls ?? undefined}
      className={clsx("relative isolate h-full w-full touch-none select-none overflow-hidden bg-paper", live && "cursor-grab active:cursor-grabbing", className)}>
      {!live ? <Flat design={design} text={text} aspect={config.locked.aspect} className="absolute inset-0" /> : null}
      {/* The canvas layer: mountDesign puts its canvas here, under every overlay. */}
      <div ref={box} className="absolute inset-0" />
      {mode === "studio" ? (
        <span data-testid="design-lock" className={clsx("absolute left-3 top-3 inline-flex h-9 items-center gap-1.5 rounded-pill px-3 text-[0.8125rem] font-semibold text-cream shadow-[inset_0_0_0_1px_var(--line-2)]", GLASS)}>
          <Lock size={14} aria-hidden />{text} stays<span className="hidden sm:inline"> · {MODELS[model].lock}</span>
        </span>
      ) : null}
      {live ? (
        <>
          <div role="group" aria-label="Time of day" className={clsx("absolute top-3 flex rounded-pill p-1", mode === "studio" ? "right-3" : "left-3", GLASS)}>
            {(["dusk", "night"] as const).map((t) => (
              <button key={t} type="button" aria-pressed={time === t} data-testid={`design-time-${t}`} onClick={() => setTime(t)}
                className={clsx("h-8 rounded-pill px-3 text-[0.8125rem] font-semibold capitalize", time === t ? "bg-raised text-ink" : "text-ink-2")}>{t}</button>
            ))}
          </div>
          {mode === "studio" ? (
            <div className="absolute inset-x-3 bottom-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {SHOT_KEYS.filter((k) => k !== "hero").map((k) => {
                const on = s.shot === k;
                return (
                  <button key={k} type="button" aria-pressed={on} data-testid="design-shot" data-shot={k}
                    onClick={() => studio.set({ shot: on ? "hero" : k })}
                    className={clsx("h-8 shrink-0 rounded-pill px-3 text-[0.8125rem]", on ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]" : clsx(GLASS, "text-cream"))}>
                    {shotLabel(model, k)}
                  </button>
                );
              })}
            </div>
          ) : null}
          {!touched ? <span aria-hidden className={clsx("absolute left-1/2 top-14 -translate-x-1/2", LOOK.hintClass)}>{LOOK.hint}</span> : null}
          <span aria-live="polite" data-testid="design-note"
            className={clsx("absolute left-1/2 top-24 -translate-x-1/2 transition-opacity duration-300", LOOK.hintClass, s.note && mode === "studio" ? "opacity-100" : "opacity-0")}>
            {mode === "studio" ? s.note : null}
          </span>
        </>
      ) : null}
      {children}
    </div>
  );
}

/** The entry page's own dusk/night switch (no studio store there). */
function useViewTime(mode: "studio" | "view", view: React.RefObject<DesignView | null>) {
  const [time, setTime] = useState<"dusk" | "night">("night");
  return {
    time,
    set: (t: "dusk" | "night") => { if (mode !== "view") return; setTime(t); view.current?.setTime(t); },
  };
}
