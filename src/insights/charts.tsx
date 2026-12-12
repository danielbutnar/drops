"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { formatCount } from "@/components/ui/Bits";
import { bucketLabel } from "@/insights/format";

/**
 * Small SVG charts in DESIGN §8 colours: marks in ink or seq-1…6, hairline grid in `line`,
 * labels directly on the marks. Volt never appears in a chart.
 */

/** Votes over time: an area in seq tones, the peak labelled directly. */
export function TimeCurve({ points, bucket }: { points: [string, number][]; bucket: number | null }) {
  // Desktop draws the canvas at the card's real width (1 unit = 1 px) and taller, so the curve
  // fills the card and the labels stay 12 px instead of scaling with it (DESKTOP_AUDIT row 6).
  const wide = useMedia(DESKTOP);
  const [figure, setFigure] = useState<HTMLElement | null>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  useEffect(() => {
    if (!wide || !figure) return;
    const ro = new ResizeObserver(([e]) => setMeasured(Math.round(e.contentRect.width)));
    ro.observe(figure);
    return () => ro.disconnect();
  }, [wide, figure]);
  const desk = wide && measured !== null && measured > 0;
  const W = desk ? measured : 350;
  const H = desk ? Math.round(Math.min(320, Math.max(220, measured * 0.3))) : 132;
  const label = desk ? 12 : 11;
  const top = 22;
  const bottom = 20;
  if (points.length < 2) {
    return <p className="text-body text-ink-2">Not enough votes in this window to draw a curve.</p>;
  }
  const max = Math.max(1, ...points.map((p) => p[1]));
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const area = `${line}L${W},${H - bottom}L0,${H - bottom}Z`;
  const peakIndex = points.reduce((best, p, i) => (p[1] > points[best][1] ? i : best), 0);
  const px = x(peakIndex);
  const anchor = px > W * 0.7 ? "end" : px < W * 0.3 ? "start" : "middle";
  const unit = (bucket ?? 86_400) < 3600 * 2 ? "hour" : (bucket ?? 86_400) < 86_400 ? "6 h" : "day";
  return (
    <figure ref={setFigure} className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label={`Votes over time. Peak ${points[peakIndex][1]} votes per ${unit} on ${bucketLabel(points[peakIndex][0], bucket)}.`}>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={0} x2={W} y1={top + f * (H - top - bottom)} y2={top + f * (H - top - bottom)} stroke="var(--line)" strokeWidth={1} />
        ))}
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--seq-3)" strokeWidth={1} />
        <path d={area} fill="var(--seq-2)" />
        <path d={line} fill="none" stroke="var(--seq-6)" strokeWidth={1.75} strokeLinejoin="round" />
        <circle cx={px} cy={y(points[peakIndex][1])} r={3.5} fill="var(--seq-6)" />
        <text x={px} y={y(points[peakIndex][1]) - 8} textAnchor={anchor} fill="var(--ink)" fontSize={label + 1} fontWeight={600} fontFamily="var(--font-inter)">
          {`Peak ${formatCount(points[peakIndex][1])} / ${unit}`}
        </text>
        <text x={0} y={H - 4} fill="var(--ink-2)" fontSize={label} fontFamily="var(--font-inter)">{bucketLabel(points[0][0], bucket)}</text>
        <text x={W} y={H - 4} textAnchor="end" fill="var(--ink-2)" fontSize={label} fontFamily="var(--font-inter)">{bucketLabel(points[points.length - 1][0], bucket)}</text>
      </svg>
      <figcaption className="text-caption text-ink-2">Votes per {unit}, Bucharest time.</figcaption>
    </figure>
  );
}

/** Horizontal bars with the label and the number on the bar row. */
export function BarList({ rows, max, className }: {
  rows: { key: string; label: string; value: number; display?: string; note?: string; tone?: string }[];
  max?: number;
  className?: string;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={clsx("flex flex-col gap-2.5", className)}>
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-label">{r.label}</span>
            <span className="nums shrink-0 font-mono text-mono text-ink-2">{r.display ?? formatCount(r.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-pill bg-sunken">
            <div className="h-full rounded-pill" style={{ width: `${Math.max(2, (100 * r.value) / top)}%`, background: r.tone ?? "var(--seq-5)" }} />
          </div>
          {r.note ? <span className="text-caption text-ink-2">{r.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** The content engine: four (or five) steps, seq bars getting lighter as they narrow. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const max = Math.max(1, ...steps.map((s) => s.value));
  const tones = ["var(--seq-3)", "var(--seq-4)", "var(--seq-5)", "var(--seq-6)", "var(--seq-6)"];
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s, i) => (
        <li key={s.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
          <div className="h-7 overflow-hidden rounded-thumb bg-sunken">
            <div className="flex h-full items-center rounded-thumb px-2" style={{ width: `${Math.max(6, (100 * s.value) / max)}%`, background: tones[i] }} />
          </div>
          <span className="nums w-16 text-right font-display text-heading">{formatCount(s.value, { compact: true })}</span>
          <span className="col-span-2 -mt-0.5 text-caption text-ink-2">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}
