"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { precheck } from "@/ai/precheck";
import { dropOf, entryOf } from "@/lib/api/feed";
import { ensureAccount } from "@/lib/auth/actions";
import type { Tables } from "@/lib/database.types";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import { PROFILE_LITE, type AvatarParams, type DropWithOwner, type EntryWithAuthor, type ProfileLite } from "@/lib/types";
import type { Socials } from "@/share/socials";
import { withRoom } from "@/lib/api/roomTotals";

type RawDrop = Tables<"drops"> & { owner: ProfileLite };
type RawEntry = Tables<"entries"> & { author: ProfileLite };

const DROP_SELECT = `*, owner:profiles!drops_owner_id_fkey(${PROFILE_LITE})`;
const LURKER = JSON.stringify({ lurker: true });
const ENTRY_SELECT = `*, author:profiles!entries_author_id_fkey(${PROFILE_LITE})`;

/** A Moment: a made-real Drop this person shaped. Says that they took part, never their vote. */
export type Moment = {
  drop: DropWithOwner;
  winner: EntryWithAuthor | null;
  role: "winner" | "chain" | "entered" | "remixed" | "voted";
  sharePct: number | null;
  at: string;
};

/**
 * The Made real tab: every made-real Drop the person entered, remixed, voted on or is credited
 * in. drop_participants records only that they took part (never which entry they voted for).
 */
export function useMoments(userId: string | undefined, handle: string) {
  return useQuery({
    queryKey: qk.profileTab(handle, "made-real"),
    enabled: !!userId,
    queryFn: async (): Promise<Moment[]> => {
      const supabase = getSupabase();
      const [parts, credits] = await Promise.all([
        supabase.from("drop_participants")
          .select(`entered, remixed, voted, created_at, drop:drops!drop_participants_drop_id_fkey!inner(${DROP_SELECT})`)
          .eq("user_id", userId as string).eq("drop.status", "made_real").limit(100),
        supabase.from("credits").select(`drop_id, entry_id, role, share_pct, created_at, drop:drops!credits_drop_id_fkey(${DROP_SELECT})`)
          .eq("user_id", userId as string).limit(100),
      ]);
      if (parts.error) throw parts.error;
      if (credits.error) throw credits.error;
      const byDrop = new Map<string, Moment>();
      for (const row of parts.data ?? []) {
        const r = row as unknown as { entered: boolean; remixed: boolean; voted: boolean; created_at: string; drop: RawDrop };
        byDrop.set(r.drop.id, { drop: dropOf(r.drop), winner: null, role: r.remixed ? "remixed" : r.entered ? "entered" : "voted", sharePct: null, at: r.drop.closed_at ?? r.created_at });
      }
      for (const row of credits.data ?? []) {
        const r = row as unknown as { drop_id: string; role: "winner" | "chain"; share_pct: number; created_at: string; drop: RawDrop | null };
        if (!r.drop || r.drop.status !== "made_real") continue;
        const current = byDrop.get(r.drop_id);
        const best = current?.role === "winner" ? current.role : r.role;
        byDrop.set(r.drop_id, { drop: dropOf(r.drop), winner: null, role: best, sharePct: Number(r.share_pct), at: r.created_at });
      }
      const moments = [...byDrop.values()];
      const winnerIds = moments.map((m) => m.drop.winner_entry_id).filter((id): id is string => !!id);
      if (winnerIds.length > 0) {
        const { data, error } = await supabase.from("entries").select(ENTRY_SELECT).in("id", winnerIds);
        if (error) throw error;
        const winners = new Map((data ?? []).map((row) => [row.id, entryOf(row as unknown as RawEntry)]));
        for (const m of moments) m.winner = m.drop.winner_entry_id ? winners.get(m.drop.winner_entry_id) ?? null : null;
      }
      const rank = { winner: 0, chain: 1, remixed: 2, entered: 3, voted: 4 } as const;
      return withRoom(moments.sort((a, b) => rank[a.role] - rank[b.role] || b.at.localeCompare(a.at)));
    },
  });
}

export type EntryWithDrop = EntryWithAuthor & { drop: DropWithOwner; parentHandle: string | null };

/** Entries by this person (Created), or only their remixes (Remixed), with their Drop. */
export function useAuthorEntries(userId: string | undefined, handle: string, which: "created" | "remixed") {
  return useQuery({
    queryKey: qk.profileTab(handle, which),
    enabled: !!userId,
    queryFn: async (): Promise<EntryWithDrop[]> => {
      let query = getSupabase().from("entries")
        .select(`${ENTRY_SELECT}, drop:drops!entries_drop_id_fkey(${DROP_SELECT}), parent:entries!parent_id(author:profiles!entries_author_id_fkey(handle))`)
        .eq("author_id", userId as string).eq("status", "published");
      if (which === "remixed") query = query.not("parent_id", "is", null);
      const { data, error } = await query.order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []).flatMap((row) => {
        const r = row as unknown as RawEntry & { drop: RawDrop | null; parent: { author: { handle: string } | null } | null };
        return r.drop ? [{ ...entryOf(r), drop: dropOf(r.drop), parentHandle: r.parent?.author?.handle ?? null }] : [];
      });
    },
  });
}

/** Followers or following of a profile, newest first. */
export function useFollowList(profileId: string | undefined, handle: string, which: "followers" | "following") {
  return useQuery({
    queryKey: qk.profileTab(handle, which),
    enabled: !!profileId,
    queryFn: async (): Promise<ProfileLite[]> => {
      const supabase = getSupabase();
      const { data, error } = which === "followers"
        ? await supabase.from("follows").select(`created_at, person:profiles!follows_follower_id_fkey!inner(${PROFILE_LITE})`).eq("followee_id", profileId as string).not("person.avatar", "cs", LURKER).order("created_at", { ascending: false }).limit(200)
        : await supabase.from("follows").select(`created_at, person:profiles!follows_followee_id_fkey!inner(${PROFILE_LITE})`).eq("follower_id", profileId as string).not("person.avatar", "cs", LURKER).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      // Voter-only seed fans (avatar.lurker) stay out of follower lists.
      return (data ?? []).map((row) => (row as unknown as { person: ProfileLite }).person)
        .filter((p) => p && !(p.avatar as { lurker?: boolean } | null)?.lurker);
    },
  });
}

/**
 * Edit the presentational fields of your own profile. The words pass the AI precheck first
 * ("bio"): held words are not saved and the caller says so calmly. The handle changes only
 * on the server.
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; handle: string; display_name: string; bio: string; city: string; avatar?: AvatarParams; socials?: Socials }) => {
      await ensureAccount();
      const display_name = input.display_name.trim().slice(0, 40);
      const bio = input.bio.trim().slice(0, 160);
      const city = input.city.trim().slice(0, 40);
      if (display_name === "") throw new Error("Add a name people will see.");
      const check = await precheck("bio", [display_name, bio, city]);
      if (check.verdict === "hold") return { held: true as const };
      const { error } = await getSupabase().from("profiles")
        .update({ display_name, bio, city: city === "" ? null : city, ...(input.avatar ? { avatar: input.avatar } : {}), ...(input.socials ? { socials: input.socials } : {}) }).eq("id", input.id);
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.profile(input.handle) }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
      return { held: false as const };
    },
  });
}
