import { OG_SIZE, artOf, compact, fallbackCard, labelOf, ogClient, renderCard } from "@/components/social/og";

export const alt = "A Drop on Drops";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Share card for a Drop: its title as the poster line, the owner and the crowd as the credit. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = ogClient();
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id)) return fallbackCard();
  const { data } = await supabase.from("drops")
    .select("title, type, status, participants_count, entries_count, owner:profiles!drops_owner_id_fkey(handle, display_name, demo_note)")
    .eq("id", id).neq("status", "draft").maybeSingle();
  const drop = data as unknown as { title: string; type: string; status: string; participants_count: number; entries_count: number; owner: { handle: string; display_name: string; demo_note: string | null } | null } | null;
  if (!drop) return fallbackCard();
  const demo = !!drop.owner?.demo_note;
  const madeReal = !demo && drop.status === "made_real";
  const state = madeReal ? "Made real" : drop.status === "live" ? "Live now" : drop.status === "finalists" ? "Final vote" : "Closed";
  return renderCard({
    art: artOf(drop.type, drop.owner?.handle),
    label: labelOf(drop.type),
    kicker: `${drop.owner?.display_name ?? "Drops"}${demo ? " · demo concept" : ""}`,
    headline: drop.title,
    credit: drop.status === "live" ? "Fans create it, fans vote it, the winner becomes real." : `By ${drop.owner?.display_name ?? "an artist"} and the fans`,
    stats: [state, `${compact(drop.participants_count)} fans in`, `${compact(drop.entries_count)} entries`],
    madeReal,
  });
}
