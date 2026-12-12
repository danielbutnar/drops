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

