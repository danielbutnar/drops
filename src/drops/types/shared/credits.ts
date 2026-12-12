/** Credit-chain helpers shared by every type (no JSX: also used by clip scenes). */
import type { ChainLink } from "@/drops/types/types";

/** Root first, winner last, whatever order the credits arrived in. */
export function orderChain<P>(chain: ChainLink<P>[]): ChainLink<P>[] {
  return [...chain].sort((a, b) => {
    if (a.role !== b.role) return a.role === "winner" ? 1 : -1;
    return (a.entry.generation ?? 0) - (b.entry.generation ?? 0);
  });
}

/** "Line by @c · remixed from @b · originally by @a". */
export function creditRoll<P>(chain: ChainLink<P>[], by: string): string[] {
  const ordered = orderChain(chain);
  if (ordered.length === 0) return [];
  const winner = ordered[ordered.length - 1];
  const lines = [`${by} @${winner.author.handle}`];
  for (let i = ordered.length - 2; i >= 0; i -= 1) {
    lines.push(i === 0 ? `originally by @${ordered[i].author.handle}` : `remixed from @${ordered[i].author.handle}`);
  }
  return lines;
}


/**
 * Real-artist Drops (Global Records) are demo concepts: tagged, never shown as made real
 * (SPEC §10). The engine hands types a DropWithOwner at runtime; the owner's demo_note marks it.
 */
export function isDemoConcept(drop: unknown): boolean {
  // A real name shown with the organisers' permission carries a demo note (PRODUCT_MODEL §3.6).
  // A verified tick is not a demo marker: @drops is verified and real (§3.5).
  const owner = (drop as { owner?: { demo_note?: string | null } | null } | null)?.owner;
  return Boolean(owner && (owner.demo_note ?? "").trim() !== "");
}

/** The URL the app serves an official media file at (signed redirect from the private bucket). */
export function mediaUrl(path: string): string {
  return `/api/media/${path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
}

/** The owner's proof text, with the seed's {votes}/{participants} placeholders filled in. */
export function proofText(drop: { made_real: { text?: string } | null; votes_count: number; participants_count: number }): string | null {
  const text = drop.made_real?.text;
  if (!text) return null;
  return text.replace(/\{votes\}/g, drop.votes_count.toLocaleString("en")).replace(/\{participants\}/g, drop.participants_count.toLocaleString("en"));
}
