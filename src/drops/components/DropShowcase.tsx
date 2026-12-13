"use client";

/** The type's showcase on the Drop page (its one real-time view), fed the leading entry. */
import { parseEntry } from "@/drops/registry";
import type { RegisteredDropType } from "@/drops/types/types";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

export function DropShowcase({ type, drop, lead, winner, still }: {
  type: RegisteredDropType; drop: DropWithOwner; lead: EntryWithAuthor | null; winner: boolean; still: boolean;
}) {
  const Showcase = type.Showcase;
  if (!Showcase) return null;
  const payload = lead ? parseEntry(type, lead.payload) : null;
  return <Showcase drop={drop} still={still} lead={lead && payload ? { id: lead.id, payload, author: lead.author, winner } : null} />;
}
