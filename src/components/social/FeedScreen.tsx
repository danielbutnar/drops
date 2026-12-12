"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DropCard } from "@/components/social/DropCard";
import { UnderlineTabs } from "@/components/ui/Bits";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useDrops } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";

type Tab = "for-you" | "following" | "live";

/** Ids of the accounts the signed-in user follows. */
function useFolloweeIds() {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.feed("followees", userId),
    enabled: userId !== null,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await getSupabase().from("follows").select("followee_id").eq("follower_id", userId as string).limit(500);
      if (error) throw error;
      return (data ?? []).map((row) => row.followee_id);
    },
  });
}

/** Home. Tabs: For you (live first, then made real), Following, Live. */
export function FeedScreen() {
  const [tab, setTab] = useState<Tab>("for-you");
  const { userId } = useSession();
  const all = useDrops("all", { limit: 40 });
  const followees = useFolloweeIds();

  const drops = all.data ?? [];
  const order = { live: 0, finalists: 0, made_real: 1, closed: 2, draft: 3 } as const;
  const visible =
    tab === "live" ? drops.filter((d) => d.status === "live" || d.status === "finalists")
    : tab === "following" ? drops.filter((d) => (followees.data ?? []).includes(d.owner_id))
    : [...drops].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <div className="flex flex-col gap-4">
      <UnderlineTabs label="Feed" value={tab} onChange={setTab} options={[
        { value: "for-you", label: "For you", testId: "feed-tab-for-you" },
        { value: "following", label: "Following", testId: "feed-tab-following" },
        { value: "live", label: "Live", testId: "feed-tab-live" },
      ]} />
      <div className="flex flex-col gap-3 px-gutter">
        {all.isLoading ? (
          <div role="status" aria-label="Loading" className="flex flex-col gap-3">
            <Skeleton className="h-[380px] rounded-card" />
            <Skeleton className="h-[380px] rounded-card" />
          </div>
        ) : all.isError ? (
          <ErrorState error={all.error} onRetry={() => void all.refetch()} />
        ) : visible.length === 0 ? (
          tab === "following" ? (
            <EmptyState title={userId ? "Nobody you follow has a Drop yet" : "Follow artists to fill this tab"} body="Find artists, festivals and brands in Discover." action={<LinkButton href="/discover" variant="secondary" size="sm">Open Discover</LinkButton>} />
          ) : (
            <EmptyState title="No Drops are live yet" body="Be the one who starts: open a Drop and let people create with you." action={<LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>} />
          )
        ) : (
          visible.map((drop) => <DropCard key={drop.id} drop={drop} />)
        )}
      </div>
    </div>
  );
}
