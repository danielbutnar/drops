"use client";

import { memo, useMemo } from "react";
import { getDropType, parseConfig, parseEntry, entryText } from "@/drops/registry";
import type { ChainLink } from "@/drops/types/types";
import type { Drop, Entry, ProfileLite } from "@/lib/types";

type Props = { drop: Drop; entry: Pick<Entry, "payload"> & { id?: string }; author?: ProfileLite | null };

/** The winner of a Drop made real carries the MADE REAL stamp wherever it shows. */
const stampedOf = (drop: Drop, entry: { id?: string }) => drop.status === "made_real" && entry.id !== undefined && drop.winner_entry_id === entry.id;

/** For entries of a type this build does not know (or a payload that fails its schema). */
function FallbackArt({ drop, entry }: Props) {
  return (
    <div data-type={drop.type} className="art flex h-full min-h-40 w-full flex-col justify-end rounded-[inherit] p-4">
      <div className="rounded-field bg-art-chip p-3">
        <span className="font-serif text-quote font-semibold">{entryText(drop.type, entry.payload)}</span>
      </div>
    </div>
  );
}

function resolve(drop: Drop, payload: unknown) {
  const type = getDropType(drop.type);
  const config = parseConfig(type, drop.config);
  const parsed = parseEntry(type, payload);
  return type && config && parsed ? { type, drop: { ...drop, config }, payload: parsed } : null;
}

/**
 * The type's Preview for any entry, with a safe fallback. Fills its container. Memoized, and the
 * parse is too: lists (the leaderboard, feeds) re-render on every tally tick, the art doesn't.
 */
export const EntryPreview = memo(function EntryPreview(props: Props) {
  const r = useMemo(() => resolve(props.drop, props.entry.payload), [props.drop, props.entry.payload]);
  if (!r) return <FallbackArt {...props} />;
  return <r.type.Preview drop={r.drop} payload={r.payload} author={props.author} stamped={stampedOf(props.drop, props.entry)} />;
});

/** The type's Full render (entry page). */
export function EntryFull(props: Props) {
  const r = resolve(props.drop, props.entry.payload);
  if (!r) return <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art"><FallbackArt {...props} /></div>;
  return <r.type.Full drop={r.drop} payload={r.payload} author={props.author} entryId={props.entry.id} stamped={stampedOf(props.drop, props.entry)} />;
}

/** The type's RealView for the winner of a Drop that was made real. */
export function EntryReal(props: Props & { chain: ChainLink<Record<string, unknown>>[] }) {
  const r = resolve(props.drop, props.entry.payload);
  if (!r) return <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art"><FallbackArt {...props} /></div>;
  return <r.type.RealView drop={r.drop} payload={r.payload} author={props.author} chain={props.chain} />;
}

/** The type's Board for the Drop page (the whole Drop's standings), if the type has one. */
export function DropBoard({ drop }: { drop: Drop }) {
  const type = getDropType(drop.type);
  const config = type ? parseConfig(type, drop.config) : null;
  if (!type?.Board || !config) return null;
  return <type.Board drop={{ ...drop, config }} />;
}
