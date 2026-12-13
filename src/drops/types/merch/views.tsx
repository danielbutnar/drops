"use client";

/** How merch looks: a pressed product shot in tiles, the garment in 3D where one live view is wanted, and the shop once it's real. */
import clsx from "clsx";
import { Check, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { isDemoConcept } from "@/drops/types/shared/credits";
import { CreditList, FullPanel, STAMP_ZONE } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import { FlatLay } from "./flat";
import { primarySide, type Side } from "./garment";
import { AREA_LABEL, printLabel, priceOf, type MerchConfig, type MerchEntry } from "./model";
import { GarmentViewer } from "./viewer";

const GARMENT_LABEL: Record<string, string> = { tee: "Tee", "oversized tee": "Oversized tee", "tank top": "Tank top", hoodie: "Hoodie" };
export const garmentLabel = (g: string) => GARMENT_LABEL[g] ?? g;
const euro = (n: number) => `€${n.toLocaleString("en", { maximumFractionDigits: 2 })}`;

/** The 3D garment with a Front/Back switch; follows the print to the side it sits on. */
export function LiveGarment({ payload, className, stamped }: { payload: MerchEntry; className?: string; stamped?: boolean }) {
  const printSide = primarySide(payload);
  const [chosen, setChosen] = useState<{ side: Side; forPrint: Side } | null>(null);
  // A new placement on the other side turns the garment to it; the switch and dragging override.
  const side = chosen && chosen.forPrint === printSide ? chosen.side : printSide;
  const choose = (s: Side) => setChosen({ side: s, forPrint: printSide });
  return (
    <div className={clsx("relative h-full w-full", className)}>
      <GarmentViewer entry={payload} side={side} onSide={choose}>
        {/* Inside the viewer's frame; on the left when the host's MADE REAL stamp holds the top-right corner. */}
        <div role="radiogroup" aria-label="Side" className={clsx("absolute top-3 flex rounded-pill bg-art-chip p-1", stamped ? "left-3" : "right-3")}>
        {(["front", "back"] as Side[]).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} data-testid="merch-side" data-side={s} onClick={() => choose(s)}
            className={clsx("h-9 rounded-pill px-3 text-caption font-semibold capitalize transition-colors duration-[180ms]", side === s ? "bg-cream text-paper" : "text-cream")}>
            {s}
          </button>
        ))}
        </div>
      </GarmentViewer>
    </div>
  );
}

export function Preview({ drop, payload, author, live, stamped }: EntryViewProps<MerchConfig, MerchEntry>) {
  const demo = isDemoConcept(drop);
  if (live) return <LiveGarment payload={payload} className="rounded-[inherit]" stamped={stamped} />;
  return (
    <div data-type="merch" className="@container relative h-full min-h-40 w-full overflow-hidden rounded-[inherit] bg-paper">
      <FlatLay entry={payload} className="absolute inset-0" />
      <div className={clsx("absolute inset-x-3 top-3 flex items-start gap-2 @max-[220px]:hidden", stamped ? `justify-start ${STAMP_ZONE}` : "justify-between")}>
        <span className="truncate rounded-tag bg-cream px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">{payload.color.name} {garmentLabel(payload.garment)}</span>
        {demo ? <span className="shrink-0 rounded-tag bg-art-chip px-2 py-1 text-micro uppercase text-cream">Demo concept</span> : null}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 scrim-b px-3 pb-3 pt-10 @min-[300px]:px-4 @min-[300px]:pb-4">
        <div className="min-w-0">
          <p className={clsx("line-clamp-2 break-words font-display text-[1.25rem] leading-6 text-cream @max-[220px]:text-[1rem] @max-[220px]:leading-5", payload.print.kind !== "design_entry" && "uppercase")}>{printLabel(payload)}</p>
          {author ? <p className="truncate text-caption text-cream/80 @max-[220px]:hidden">designed by @{author.handle}</p> : null}
        </div>
        <span className="shrink-0 rounded-pill bg-art-chip px-2.5 py-1 font-mono text-[0.75rem] uppercase leading-4 text-cream @max-[220px]:hidden">{euro(priceOf(drop, payload))}</span>
      </div>
    </div>
  );
}

function Specs({ payload }: { payload: MerchEntry }) {
  const rows: [string, string][] = [
    ["Garment", `${payload.color.name} ${garmentLabel(payload.garment).toLowerCase()}`],
    ["Print", printLabel(payload)],
    ["Where", payload.placement.map((a) => AREA_LABEL[a]).join(" + ")],
    ["Size", `${Math.round(payload.scale * 100)}%`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
      {rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-micro uppercase text-ink-2">{k}</dt><dd className="break-words text-body">{v}</dd></div>)}
      {payload.print.glow_in_dark ? <p className="col-span-2 text-caption text-ink-2">Printed in glow-in-the-dark ink.</p> : null}
    </dl>
  );
}

export function Full(props: EntryViewProps<MerchConfig, MerchEntry>) {
  const { drop, payload, stamped } = props;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art"><LiveGarment payload={payload} stamped={stamped} /></div>
      <FullPanel>
        <p className="font-mono text-mono uppercase text-ink-2">{euro(priceOf(drop, payload))} if it wins and goes on sale</p>
        <Specs payload={payload} />
      </FullPanel>
    </div>
  );
}

const SIZES = ["S", "M", "L", "XL"] as const;

function Checkout({ title, price, size, onClose }: { title: string; price: number; size: string; onClose: () => void }) {
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState(false);
  return (
    <Sheet title={done ? "Demo order placed" : "Checkout"} caption="Demo shop: no payment" onClose={onClose} testId="merch-checkout"
      footer={done ? <Button block variant="secondary" onClick={onClose}>Back to the Drop</Button> : (
        <Button block onClick={() => setDone(true)} data-testid="merch-place-order">Place demo order · {euro(price * qty)}</Button>
      )}>
      <div className="flex flex-col gap-4">
        <p className="rounded-field bg-warn-soft px-4 py-3 text-label text-warn" data-testid="merch-demo-note">Demo, no payment. Nothing is charged and nothing ships.</p>
        {done ? (
          <div data-testid="merch-order-done" className="flex flex-col items-center gap-2 py-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-pill bg-volt text-volt-ink"><Check size={28} strokeWidth={2.5} aria-hidden /></span>
            <p className="font-display text-[1.5rem] uppercase leading-7">{qty} × {title}, size {size}</p>
            <p className="text-body text-ink-2">That&rsquo;s how buying the fans&rsquo; design would feel. In this demo nothing was charged.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><p className="text-label">{title}</p><p className="text-caption text-ink-2">Size {size}</p></div>
              <div className="flex items-center gap-2" role="group" aria-label="Quantity">
                <button type="button" aria-label="One fewer" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-11 w-11 items-center justify-center rounded-pill bg-sunken text-[1.25rem]">−</button>
                <span className="nums w-6 text-center font-mono">{qty}</span>
                <button type="button" aria-label="One more" onClick={() => setQty((q) => Math.min(5, q + 1))} className="flex h-11 w-11 items-center justify-center rounded-pill bg-sunken text-[1.25rem]">+</button>
              </div>
            </div>
            <dl className="flex flex-col gap-1.5 border-t border-line pt-3 text-body">
              <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd className="nums font-mono">{euro(price * qty)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-2">Pick up at the festival gate</dt><dd className="nums font-mono">€0</dd></div>
              <div className="flex justify-between text-label"><dt>Total</dt><dd className="nums font-mono">{euro(price * qty)}</dd></div>
            </dl>
          </>
        )}
      </div>
    </Sheet>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<MerchConfig, MerchEntry>) {
  const demo = isDemoConcept(drop);
  const price = priceOf(drop, payload);
  const [size, setSize] = useState<string>("M");
  const [buying, setBuying] = useState(false);
  const commission = (drop.rules as { commission_pct?: number }).commission_pct;
  const title = `${drop.config.collection ?? drop.title.replace(/^Make (the|our)\s+/i, "")}, ${payload.color.name.toLowerCase()} ${garmentLabel(payload.garment).toLowerCase()}`;
  return (
    <div data-testid="merch-real" className="overflow-hidden rounded-card bg-surface shadow-1">
      <div className="relative aspect-[4/5] w-full"><LiveGarment payload={payload} /></div>
      <div className="flex flex-col gap-3 p-4">
        <span className="text-micro uppercase text-volt">{demo ? "On sale · demo shop" : "On sale"}</span>
        <p className="font-display text-display-m uppercase">{printLabel(payload)}</p>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-body text-ink-2">{title}</p>
          <p className="nums shrink-0 font-mono text-[1.25rem] font-bold">{euro(price)}</p>
        </div>
        <div role="radiogroup" aria-label="Size" className="flex gap-2">
          {SIZES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={size === s} data-testid="merch-size" onClick={() => setSize(s)}
              className={clsx("h-11 w-12 rounded-field text-chip", size === s ? "bg-ink text-paper" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>{s}</button>
          ))}
        </div>
        <Button block icon={<ShoppingBag size={18} aria-hidden />} onClick={() => setBuying(true)} data-testid="merch-buy">Buy · {euro(price)}</Button>
        <p className="text-caption text-ink-2">Demo, no payment: the checkout shows the flow and charges nothing.{commission ? ` ${commission}% of net sales go to the fans who designed it.` : ""}</p>
        <CreditList chain={chain} by="designed by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
      {buying ? <Checkout title={title} price={price} size={size} onClose={() => setBuying(false)} /> : null}
    </div>
  );
}
