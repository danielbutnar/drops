import { OG_SIZE, artOf, compact, fallbackCard, ogClient, renderCard } from "@/components/social/og";

export const alt = "A profile on Drops";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Share card for a profile: the name as the poster line, what they helped make real first. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const supabase = ogClient();
  if (!supabase || !/^[a-z0-9_.]{2,40}$/i.test(handle) || handle === "me") return fallbackCard();
  const { data: profile } = await supabase.from("profiles")
    .select("id, handle, display_name, kind, followers_count, demo_note").eq("handle", handle.toLowerCase()).maybeSingle();
  if (!profile) return fallbackCard();
  const { data: made } = await supabase.from("drop_participants")
    .select("drop_id, drop:drops!drop_participants_drop_id_fkey!inner(status)").eq("user_id", profile.id).eq("drop.status", "made_real");
  const madeReal = made?.length ?? 0;
  return renderCard({
    art: artOf("song_title", profile.handle),
    label: profile.kind === "fan" ? "Fan" : profile.kind,
    kicker: `@${profile.handle}${profile.demo_note ? " · demo concept" : ""}`,
    headline: profile.display_name,
    credit: madeReal > 0 ? `Helped make ${madeReal} ${madeReal === 1 ? "thing" : "things"} real` : "On Drops: fans make it real",
    stats: [`${madeReal} made real`, `${compact(profile.followers_count)} followers`],
    madeReal: false,
    avatar: { initial: profile.display_name.trim().charAt(0).toUpperCase() || "D" },
  });
}
