import { OG_SIZE, artOf, compact, fallbackCard, labelOf, ogClient, payloadText, renderCard } from "@/components/social/og";

export const alt = "A fan entry on Drops";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Share card for an entry: the fan's words as the poster line, the author and the Drop as the credit. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = ogClient();
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id)) return fallbackCard();
  const { data } = await supabase.from("entries")
    .select("id, payload, votes_count, generation, author:profiles!entries_author_id_fkey(handle, display_name), drop:drops!entries_drop_id_fkey(title, type, status, winner_entry_id, participants_count, owner:profiles!drops_owner_id_fkey(handle, display_name, demo_note))")
    .eq("id", id).eq("status", "published").maybeSingle();
  const row = data as unknown as {
    id: string; payload: unknown; votes_count: number; generation: number;
    author: { handle: string; display_name: string } | null;
    drop: { title: string; type: string; status: string; winner_entry_id: string | null; participants_count: number; owner: { handle: string; display_name: string; demo_note: string | null } | null } | null;
  } | null;
  if (!row?.drop || !row.author) return fallbackCard();
  const { drop } = row;
  const demo = !!drop.owner?.demo_note;
  const madeReal = !demo && drop.status === "made_real" && drop.winner_entry_id === row.id;
  return renderCard({
    art: artOf(drop.type, drop.owner?.handle),
    label: labelOf(drop.type),
    kicker: `${drop.owner?.display_name ?? "Drops"}${demo ? " · demo concept" : ""}`,
    headline: payloadText(row.payload) ?? drop.title,
    credit: `by @${row.author.handle}${row.generation > 0 ? " · a remix" : ""} · in ${drop.title}`,
    stats: [madeReal ? "Made real" : `${compact(row.votes_count)} votes`, `${compact(drop.participants_count)} fans in`],
    madeReal,
  });
}
