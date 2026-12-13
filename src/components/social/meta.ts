import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { labelOf, ogClient, payloadText } from "@/components/social/og";

/**
 * Tab titles and link previews for /d, /e and /u (UX audit #13): the item's own title and its
 * creator, e.g. "Write the missing line in „Hol” · Nora Vânt", with a matching description.
 * The root layout's template adds " · Drops". Read with the publishable key (public rows only).
 */

const UUID = /^[0-9a-f-]{36}$/i;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

function meta(title: string, description: string): Metadata {
  return {
    title,
    description,
    openGraph: { title: `${title} · Drops`, description, siteName: "Drops", type: "website" },
    twitter: { card: "summary_large_image", title: `${title} · Drops`, description },
  };
}

function stateLine(status: string): string {
  if (status === "made_real") return "Made real";
  if (status === "live") return "Open now";
  if (status === "finalists") return "Final vote";
  return "Closed";
}

/**
 * `orNotFound` (/d): a missing Drop answers a real 404 (the segment's not-found page) from the
 * lookup that already runs here, instead of a 200 with an empty screen.
 */
export async function dropMetadata(id: string, orNotFound = false): Promise<Metadata> {
  const supabase = ogClient();
  if (!supabase) return {};
  if (!UUID.test(id)) return orNotFound ? notFound() : {};
  const { data, error } = await supabase.from("drops")
    .select("title, brief, type, status, participants_count, owner:profiles!drops_owner_id_fkey(display_name, demo_note)")
    .eq("id", id).maybeSingle();
  if (error) return {};
  const drop = data as unknown as { title: string; brief: string; type: string; status: string; participants_count: number; owner: { display_name: string; demo_note: string | null } | null } | null;
  if (!drop) return orNotFound ? notFound() : { title: "Drop not found" };
  // A draft exists (no 404, its owner may open it) but gets no link preview.
  if (drop.status === "draft") return { title: "Drop not found" };
  const owner = drop.owner?.display_name ?? "Drops";
  const demo = drop.owner?.demo_note ? " Demo concept." : "";
  const fans = drop.participants_count > 0 ? ` ${drop.participants_count.toLocaleString("en")} fans in.` : "";
  // The page title template adds " · Drops": a Drop by @drops itself doesn't say it twice.
  return meta(owner === "Drops" ? clip(drop.title, 70) : `${clip(drop.title, 70)} · ${owner}`, clip(`${labelOf(drop.type)} · ${stateLine(drop.status)}. ${drop.brief}${fans}${demo}`, 200));
}

export async function entryMetadata(id: string): Promise<Metadata> {
  const supabase = ogClient();
  if (!supabase || !UUID.test(id)) return {};
  const { data } = await supabase.from("entries")
    .select("payload, votes_count, generation, author:profiles!entries_author_id_fkey(handle, display_name), drop:drops!entries_drop_id_fkey(title, status, winner_entry_id, owner:profiles!drops_owner_id_fkey(display_name))")
    .eq("id", id).eq("status", "published").maybeSingle();
  const row = data as unknown as {
    payload: unknown; votes_count: number; generation: number;
    author: { handle: string; display_name: string } | null;
    drop: { title: string; status: string; winner_entry_id: string | null; owner: { display_name: string } | null } | null;
  } | null;
  if (!row?.drop || !row.author) return { title: "Entry not found" };
  const text = payloadText(row.payload) ?? row.drop.title;
  const winner = row.drop.status === "made_real" || row.drop.status === "closed" ? "" : "Vote, remix or make your own.";
  const role = row.generation > 0 ? "A remix" : "An entry";
  const votes = row.votes_count === 1 ? "1 vote" : `${row.votes_count.toLocaleString("en")} votes`;
  return meta(
    `“${clip(text, 60)}” · @${row.author.handle}`,
    clip(`${role} by ${row.author.display_name} in “${row.drop.title}”, a Drop by ${row.drop.owner?.display_name ?? "Drops"}. ${votes}. ${winner}`, 200),
  );
}

/** `orNotFound` (/u): a missing profile answers a real 404, like dropMetadata. */
export async function profileMetadata(handle: string, orNotFound = false): Promise<Metadata> {
  const supabase = ogClient();
  if (handle === "me") return { title: "Your profile" };
  if (!supabase) return {};
  if (!/^[a-z0-9_.-]{2,40}$/i.test(handle)) return orNotFound ? notFound() : {};
  const { data: profile, error } = await supabase.from("profiles")
    .select("handle, display_name, kind, bio, followers_count, demo_note, is_test").eq("handle", handle.toLowerCase()).maybeSingle();
  if (error) return {};
  if (!profile) return orNotFound ? notFound() : { title: "Profile not found" };
  if (profile.is_test) return { title: "Profile not found" };
  const kind = profile.kind === "fan" ? "Fan" : profile.kind.charAt(0).toUpperCase() + profile.kind.slice(1);
  const followers = `${profile.followers_count.toLocaleString("en")} ${profile.followers_count === 1 ? "follower" : "followers"}`;
  const bio = profile.bio ? ` ${profile.bio}` : "";
  const demo = profile.demo_note ? ` ${profile.demo_note}` : "";
  return meta(`${clip(profile.display_name, 50)} (@${profile.handle})`, clip(`${kind} on Drops · ${followers}.${bio}${demo}`, 200));
}
