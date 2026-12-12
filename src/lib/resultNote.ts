import type { DropResult } from "@/lib/types";

const count = new Intl.NumberFormat("en-US");

/**
 * One line on how the winner was decided, read from close_drop's result. The stored result_note is
 * one fixed SQL sentence per reason ("Decided by last night's votes" fits only the Room Drop's
 * morning reveal), so a live final says what actually decided it, with the numbers.
 */
export function resultNote(result: DropResult | null | undefined, stored: string | null): string | null {
  if (!result) return stored;
  const n = result.final_votes ?? 0;
  if (result.decided_by === "final_votes") return `Decided by the room's final vote · ${count.format(n)} ${n === 1 ? "vote" : "votes"}`;
  if (result.reason === "final_below_min_votes") {
    const min = result.final_min_votes;
    return `Too few final votes (${count.format(n)}${min ? ` of ${count.format(min)}` : ""}) · decided by the open vote`;
  }
  if (result.reason === "final_not_started") return "Decided by the open vote";
  return stored;
}
