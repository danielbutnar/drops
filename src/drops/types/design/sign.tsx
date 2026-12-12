"use client";

/**
 * The parametric sign: one SVG drawn from the entry's params (sky, pattern, shape, lettering,
 * glow, animation), plus the mockups it is shown on (the entrance at dusk, a wristband, a
 * poster). Animations are CSS/SMIL inside the SVG and stop under reduced motion.
 */
import clsx from "clsx";
import { useId, useMemo, useSyncExternalStore } from "react";
import { hash } from "@/drops/types/shared/text";
import { lattice, latticeKind } from "./globe";
import { aspectOf, type DesignEntry } from "./model";

export { aspectOf } from "./model";

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => true);
}


const FONT: Record<string, { className: string; weight: number; italic?: boolean; width: number }> = {
  wide_geometric: { className: "font-sans", weight: 800, width: 0.72 },
  neon_tube: { className: "font-sans", weight: 500, width: 0.66 },
  grotesk: { className: "font-sans", weight: 900, width: 0.66 },
  stencil_custom: { className: "font-display", weight: 900, width: 0.5 },
  rounded: { className: "font-sans", weight: 700, width: 0.66 },
  retro_script: { className: "font-sans", weight: 800, italic: true, width: 0.62 },
};

export function SignArt({ design, text, aspect = "5:1", className, animate = true }: {
  design: DesignEntry; text: string; aspect?: string; className?: string; animate?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const reduced = useReducedMotion();
  const live = animate && !reduced;
  const W = Math.round(100 * aspectOf(aspect));
  const H = 100;
  const { colors, shape, lettering, pattern, animation } = design;
  const seed = hash(`${design.name}|${colors.primary}|${pattern.kind}`);
  const word = lettering.case === "lower" ? text.toLowerCase() : lettering.case === "title" ? text.charAt(0) + text.slice(1).toLowerCase() : text.toUpperCase();
  const font = FONT[lettering.style] ?? FONT.wide_geometric;
  const track = Math.max(-0.05, Math.min(0.4, lettering.tracking));
  const size = Math.min(58, (W * 0.66) / Math.max(1, word.length * (font.width + track)));
  const outline = lettering.outline || lettering.style === "neon_tube";
  const anim = animation.kind;
  const period = anim === "bpm_sync" ? 60 / (animation.bpm ?? 124) : animation.speed_s ?? (anim === "orbit" ? 12 : anim === "scan" ? 3.2 : 2.4);
  const orbit = animation.speed_s ?? 12;
  const cx = W / 2;
  const cy = H / 2;
  const rx = W * 0.4;
  const ry = 31;

  const stars = useMemo(() => {
    const n = Math.round(18 + pattern.density * 140);
    return Array.from({ length: n }, (_, i) => {
      const v = hash(`${seed}:${i}`);
      return { x: (v % 1000) / 1000 * W, y: ((v >>> 10) % 1000) / 1000 * H, r: 0.35 + ((v >>> 20) % 10) / 10, d: ((v >>> 4) % 30) / 10 };
    });
  }, [seed, pattern.density, W]);

  const ringPath = `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${2 * rx} 0 a ${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
  const ring = shape.kind === "ellipse_ring" ? (
    <g transform={`rotate(${-shape.tilt_deg} ${cx} ${cy})`} className={clsx(live && (anim === "bpm_sync" || anim === "pulse") && `beat${uid}`)}>
      {shape.ring_over_letters && lettering.cut ? <path d={ringPath} fill="none" stroke={colors.background} strokeWidth={shape.stroke * 0.7 + 6} /> : null}
      <path d={ringPath} fill="none" stroke={colors.accent} strokeWidth={shape.stroke * 0.7} filter={`url(#glow${uid})`} />
      {live && (anim === "orbit" || animation.audio_reactive) ? (
        <circle r={shape.stroke * 0.9} fill={colors.glow} filter={`url(#glow${uid})`}>
          <animateMotion dur={`${anim === "orbit" ? period : orbit}s`} repeatCount="indefinite" path={ringPath} />
        </circle>
      ) : null}
    </g>
  ) : null;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={clsx("block", className)} role="img" aria-label={`${text} sign: ${design.name}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id={`glow${uid}`} x="-20%" y="-60%" width="140%" height="220%">
          <feGaussianBlur stdDeviation="2.6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <linearGradient id={`sky${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colors.background} />
          <stop offset="1" stopColor={colors.primary} stopOpacity=".22" />
        </linearGradient>
        <linearGradient id={`ink${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset=".1" stopColor={colors.primary} />
          <stop offset=".9" stopColor={colors.glow} />
        </linearGradient>
        <filter id={`soft${uid}`} x="-10%" y="-40%" width="120%" height="180%">
          <feGaussianBlur stdDeviation="1.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <linearGradient id={`scan${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={colors.glow} stopOpacity="0" />
          <stop offset=".5" stopColor={colors.glow} stopOpacity=".55" />
          <stop offset="1" stopColor={colors.glow} stopOpacity="0" />
        </linearGradient>
        <style>{`
          .beat${uid}{transform-box:fill-box;transform-origin:center;animation:beat${uid} ${period}s ease-out infinite}
          @keyframes beat${uid}{0%{opacity:1;transform:scale(1.035)}60%{opacity:.72;transform:scale(1)}100%{opacity:1;transform:scale(1.035)}}
          .tw${uid}{animation:tw${uid} 2.8s ease-in-out infinite}
          @keyframes tw${uid}{50%{opacity:.25}}
          .bar${uid}{transform-box:fill-box;transform-origin:center;animation:bar${uid} ${Math.max(0.3, period)}s ease-in-out infinite alternate}
          @keyframes bar${uid}{from{transform:scaleY(.35)}to{transform:scaleY(1)}}
          .chase${uid}{animation:chase${uid} 0.9s steps(1) infinite}
          @keyframes chase${uid}{50%{opacity:.2}}
          .scan${uid}{animation:scan${uid} ${period}s linear infinite}
          @keyframes scan${uid}{from{transform:translateX(-${W * 0.3}px)}to{transform:translateX(${W * 1.05}px)}}
          .wave${uid}{animation:wave${uid} ${period * 1.6}s linear infinite}
          @keyframes wave${uid}{from{transform:translateX(0)}to{transform:translateX(-${W / 4}px)}}
          @media (prefers-reduced-motion: reduce){.beat${uid},.tw${uid},.bar${uid},.chase${uid},.scan${uid},.wave${uid}{animation:none}}
        `}</style>
      </defs>
      <rect width={W} height={H} fill={`url(#sky${uid})`} />

      {pattern.kind === "starfield" ? (
        <g fill={colors.glow}>
          {stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={0.35 + (i % 5) / 8} className={live && i % 3 === 0 ? `tw${uid}` : undefined} style={live ? { animationDelay: `${s.d}s` } : undefined} />)}
        </g>
      ) : pattern.kind === "sound_wave" ? (
        <g fill={colors.primary} opacity=".38">
          {Array.from({ length: 64 }, (_, i) => {
            const h = 8 + Math.abs(Math.sin(i * 0.55 + seed)) * 70 * (0.4 + pattern.density);
            return <rect key={i} x={i * (W / 64) + 1} y={cy - h / 2} width={W / 64 - 2.2} height={h} rx="1.2" className={live ? `bar${uid}` : undefined} style={live ? { animationDelay: `${(i % 8) * 0.07}s` } : undefined} />;
          })}
        </g>
      ) : pattern.kind === "concentric_waves" ? (
        <g fill="none" stroke={colors.primary} className={live && anim === "wave" ? `wave${uid}` : undefined}>
          {Array.from({ length: Math.round(4 + pattern.density * 8) }, (_, i) => (
            <ellipse key={i} cx={cx} cy={cy} rx={40 + i * (W / 18)} ry={14 + i * 8} strokeWidth="1.1" opacity={0.6 - i * 0.045} />
          ))}
        </g>
      ) : pattern.kind === "bulbs" ? (
        <g fill={colors.accent}>
          {Array.from({ length: 2 * (Math.floor((W - 12) / 12) + 1) }, (_, i): [number, number] => {
            const n = Math.floor((W - 12) / 12) + 1;
            return [6 + (i % n) * 12, i < n ? 6 : H - 6];
          })
            .map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" filter={`url(#glow${uid})`} className={live ? `chase${uid}` : undefined} style={live ? { animationDelay: `${(i % 2) * 0.45}s` } : undefined} />)}
        </g>
      ) : null}

      {shape.kind === "wave_line" ? (
        <path d={`M 0 ${cy + 30} ${Array.from({ length: 9 }, (_, i) => `Q ${(i + 0.5) * (W / 8)} ${cy + (i % 2 ? 40 : 20)} ${(i + 1) * (W / 8)} ${cy + 30}`).join(" ")}`}
          fill="none" stroke={colors.accent} strokeWidth={shape.stroke * 0.6} strokeLinecap="round" filter={`url(#glow${uid})`}
          className={live && (anim === "wave" || anim === "bpm_sync") ? (anim === "wave" ? `wave${uid}` : `beat${uid}`) : undefined} />
      ) : shape.kind === "arrow" ? (
        <path d={`M ${W * 0.06} ${cy - 30} H ${W * 0.8} V ${cy - 44} L ${W * 0.96} ${cy} L ${W * 0.8} ${cy + 44} V ${cy + 30} H ${W * 0.06} Z`}
          fill="none" stroke={colors.accent} strokeWidth={shape.stroke * 0.55} strokeLinejoin="round" filter={`url(#glow${uid})`}
          className={live && (anim === "bpm_sync" || anim === "pulse") ? `beat${uid}` : undefined} />
      ) : null}

      {shape.kind === "ellipse_ring" && !shape.ring_over_letters ? ring : null}

      <g className={live && (anim === "pulse" || anim === "bpm_sync") ? `beat${uid}` : undefined} filter={`url(#${outline ? "glow" : "soft"}${uid})`}>
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className={font.className}
          fontSize={size} fontWeight={font.weight} fontStyle={font.italic ? "italic" : undefined} letterSpacing={`${track}em`}
          fill={outline ? "none" : colors.gradient ? `url(#ink${uid})` : colors.primary} stroke={outline ? (colors.gradient ? `url(#ink${uid})` : colors.primary) : colors.background} strokeWidth={outline ? 2.4 : lettering.style === "rounded" ? 3 : 0}
          strokeLinejoin="round" paintOrder="stroke" style={{ textTransform: "none" }}>
          {word}
        </text>
      </g>
      {lettering.style === "stencil_custom" ? (
        <g fill={colors.background}>
          <rect x={cx - W * 0.4} y={cy - size * 0.06} width={W * 0.8} height={size * 0.07} />
        </g>
      ) : null}

      {shape.kind === "ellipse_ring" && shape.ring_over_letters ? ring : null}

      {live && anim === "scan" ? <rect x="0" y="0" width={W * 0.22} height={H} fill={`url(#scan${uid})`} className={`scan${uid}`} style={{ mixBlendMode: "screen" }} /> : null}
    </svg>
  );
}

/** The sign mounted at the entrance at dusk: sky, sea line, posts, the sign, its glow on the sand. */
export function SignAtDusk({ design, text, aspect, animate = true, className }: { design: DesignEntry; text: string; aspect?: string; animate?: boolean; className?: string }) {
  const { colors } = design;
  return (
    <div className={clsx("relative isolate overflow-hidden", className)}
      style={{ background: `linear-gradient(180deg, ${colors.background} 0%, color-mix(in srgb, ${colors.primary} 30%, ${colors.background}) 52%, color-mix(in srgb, ${colors.accent} 45%, ${colors.background}) 72%, var(--paper) 72.4%, var(--paper) 100%)` }}>
      <div aria-hidden className="absolute inset-x-0 top-[72%] h-[3px] opacity-60" style={{ background: colors.glow }} />
      <div aria-hidden className="absolute left-1/2 top-[74%] h-[22%] w-[90%] -translate-x-1/2 rounded-[50%] opacity-50 blur-2xl" style={{ background: colors.glow }} />
      <div aria-hidden className="absolute left-[20%] top-[40%] h-[34%] w-[1.6%] min-w-1 bg-paper" />
      <div aria-hidden className="absolute right-[20%] top-[40%] h-[34%] w-[1.6%] min-w-1 bg-paper" />
      <div className="absolute left-1/2 top-[30%] w-[92%] -translate-x-1/2 rounded-[6px] bg-paper p-[1.2%] shadow-[0_0_40px_-8px_var(--paper)]" style={{ boxShadow: `0 0 48px -6px ${colors.glow}` }}>
        <SignArt design={design} text={text} aspect={aspect} animate={animate} className="w-full rounded-[4px]" />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: "var(--grain)", backgroundSize: "120px 120px", opacity: 0.5 }} />
    </div>
  );
}

/** A festival wristband printed with the design. */
export function Wristband({ design, text, aspect, className }: { design: DesignEntry; text: string; aspect?: string; className?: string }) {
  return (
    <div className={clsx("relative flex items-center justify-center overflow-hidden bg-sunken", className)}>
      <div className="relative w-[120%] -rotate-[8deg] overflow-hidden rounded-[10px] shadow-[0_10px_30px_-10px_var(--paper)]" style={{ background: design.colors.background }}>
        <div className="flex">
          <SignArt design={design} text={text} aspect={aspect} animate={false} className="w-1/2 shrink-0" />
          <SignArt design={design} text={text} aspect={aspect} animate={false} className="w-1/2 shrink-0" />
        </div>
        <span aria-hidden className="absolute right-[12%] top-1/2 h-[60%] w-[5%] -translate-y-1/2 rounded-[3px] bg-ink-3" />
      </div>
    </div>
  );
}

/** The season poster: the sign as the headline. */
export function SignPoster({ design, text, aspect, className, place = "Costinești", line = "Season opening" }: { design: DesignEntry; text: string; aspect?: string; className?: string; place?: string; line?: string }) {
  const { colors } = design;
  return (
    <div className={clsx("relative flex flex-col items-center justify-between overflow-hidden p-[7%] text-center [container-type:inline-size]", className)} style={{ background: colors.background, color: colors.glow }}>
      <span className="font-mono text-[max(11px,6cqw)] uppercase tracking-[0.16em]">{place}</span>
      <SignArt design={design} text={text} aspect={aspect} animate={false} className="w-full" />
      <span className="font-display text-[max(13px,11cqw)] uppercase leading-none" style={{ color: colors.accent }}>{line}</span>
    </div>
  );
}

/**
 * The lattice globe in 2D (feed tiles, the entry page without WebGL, the 3D stage while it loads):
 * the same struts as the 3D globe, projected; the far half dim, the near half bright; the letter
 * band across the middle at the ring's tilt.
 */
export function GlobeAtNight({ design, text, aspect, animate = true, className }: { design: DesignEntry; text: string; aspect?: string; animate?: boolean; className?: string }) {
  const { colors } = design;
  const kind = latticeKind(design.pattern.kind);
  const paths = useMemo(() => {
    const { struts, joints } = lattice(kind, design.pattern.density);
    const tiltX = 0.22; // seen from a little above
    const P = ([x, y, z]: [number, number, number]) => {
      const yy = y * Math.cos(tiltX) - z * Math.sin(tiltX);
      const zz = y * Math.sin(tiltX) + z * Math.cos(tiltX);
      return [50 + x * 30, 46 - yy * 30, zz] as const;
    };
    let back = ""; let front = ""; let dots = "";
    for (const [a, b] of struts) {
      const p = P(a); const q = P(b);
      const seg = `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
      if (p[2] + q[2] < 0) back += seg; else front += seg;
    }
    for (const j of joints) { const p = P(j); if (p[2] > 0) dots += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}h0`; }
    return { back, front, dots };
  }, [kind, design.pattern.density]);
  const tilt = design.shape.kind === "ellipse_ring" ? design.shape.tilt_deg * 0.8 : 0;
  return (
    <div className={clsx("relative isolate overflow-hidden", className)}
      style={{ background: `radial-gradient(70% 60% at 50% 44%, color-mix(in srgb, ${colors.glow} 22%, var(--paper)), var(--paper) 70%)` }}>
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full">
        <path d="M38 78h24l3 8H35z" fill="#1a1a20" />
        <path d={paths.back} stroke={colors.accent} strokeWidth="0.45" strokeOpacity="0.28" fill="none" />
        <path d={paths.front} stroke={colors.accent} strokeWidth="0.6" strokeOpacity="0.9" fill="none" />
        {design.pattern.kind !== "none" ? <path d={paths.dots} stroke={colors.glow} strokeWidth="1.3" strokeLinecap="round" /> : null}
      </svg>
      <div className="absolute left-1/2 top-[46%] w-[74%] -translate-x-1/2 -translate-y-1/2" style={{ transform: `translate(-50%, -50%) rotate(${-tilt}deg)` }}>
        <SignArt design={design} text={text} aspect={aspect} animate={animate} className="w-full rounded-[3px]" />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: "var(--grain)", backgroundSize: "120px 120px", opacity: 0.5 }} />
    </div>
  );
}

/** A lattice weave as a small line drawing (the Pattern tiles on the globe): the front half of the real struts. */
export function LatticeGlyph({ pattern, density = 0.5, className }: { pattern: string; density?: number; className?: string }) {
  const d = useMemo(() => {
    const { struts } = lattice(latticeKind(pattern), density);
    let out = "";
    for (const [a, b] of struts) {
      if (a[2] + b[2] < 0) continue;
      out += `M${(15 + a[0] * 13).toFixed(1)} ${(15 - a[1] * 13).toFixed(1)}L${(15 + b[0] * 13).toFixed(1)} ${(15 - b[1] * 13).toFixed(1)}`;
    }
    return out;
  }, [pattern, density]);
  return (
    <svg aria-hidden viewBox="0 0 30 30" className={className} fill="none" stroke="currentColor" strokeWidth="0.7" strokeLinecap="round">
      <path d={d} />
    </svg>
  );
}
