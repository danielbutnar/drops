/**
 * One number everywhere (PRODUCT_MODEL §4.5): lists read the account counters on drops and
 * entries, and phones in the room vote without an account. withRoom() adds the room's device
 * votes to whatever a list query fetched (drops: votes, final votes, people; entries: open
 * votes), from one small map (/api/room/totals, CDN 3 s) shared by every query for 3 s.
 * The Drop page, the stage and /live add room votes themselves and don't use this.
 */

type Totals = { drops: Record<string, { open: number; final: number; devices: number }>; entries: Record<string, number> };
const EMPTY: Totals = { drops: {}, entries: {} };
let cached: { at: number; totals: Promise<Totals> } | null = null;

function roomTotals(): Promise<Totals> {
  if (typeof window === "undefined") return Promise.resolve(EMPTY);
  if (cached && Date.now() - cached.at < 3_000) return cached.totals;
  const totals = fetch("/api/room/totals")
    .then((r) => (r.ok ? (r.json() as Promise<Totals>) : EMPTY))
    .then((t) => ({ drops: t.drops ?? {}, entries: t.entries ?? {} }))
    .catch(() => EMPTY);
  cached = { at: Date.now(), totals };
  return totals;
}

function add(value: unknown, totals: Totals, depth: number): void {
  if (depth > 5 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) add(item, totals, depth + 1);
    return;
  }
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : null;
  if (id) {
    const drop = totals.drops[id];
    if (drop && typeof row.participants_count === "number") {
      row.participants_count += drop.devices;
      if (typeof row.votes_count === "number") row.votes_count += drop.open;
      if (typeof row.final_votes_count === "number") row.final_votes_count += drop.final;
    }
    const entryVotes = totals.entries[id];
    if (entryVotes && typeof row.votes_count === "number" && typeof row.drop_id === "string") row.votes_count += entryVotes;
  }
  for (const key of Object.keys(row)) {
    const child = row[key];
    if (child !== null && typeof child === "object") add(child, totals, depth + 1);
  }
}

/**
 * Starts the totals read now, so a list query fetches its rows and the totals side by side instead
 * of one after the other; the withRoom() that follows reuses the same read (3 s window above).
 */
export function warmRoom(): void {
  void roomTotals();
}

/** Adds the room's device votes to freshly fetched rows (mutates them; call once per fetch). */
export async function withRoom<T>(data: T): Promise<T> {
  const totals = await roomTotals();
  if (Object.keys(totals.drops).length === 0) return data;
  add(data, totals, 0);
  return data;
}
