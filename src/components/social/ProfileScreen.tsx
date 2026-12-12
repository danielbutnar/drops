"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { DropCard } from "@/components/social/DropCard";
import { Avatar, Chip, UnderlineTabs, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, ScreenSkeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { entryText } from "@/drops/registry";
import { useDrops } from "@/lib/api/drops";
import { useIsFollowing, useProfile, useToggleFollow } from "@/lib/api/social";
import { logOut } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";

type Tab = "made-real" | "created" | "drops";
type MadeRow = { id: string; share_pct: number; role: string; drop: { id: string; title: string; type: string } | null; entry: { id: string; payload: unknown } | null };
type CreatedRow = { id: string; payload: unknown; votes_count: number; drop: { id: string; title: string; type: string } | null };

function useMadeReal(userId: string | undefined, handle: string) {
  return useQuery({
    queryKey: qk.profileTab(handle, "made-real"),
    enabled: !!userId,
    queryFn: async (): Promise<MadeRow[]> => {
      const { data, error } = await getSupabase().from("credits")
        .select("id, share_pct, role, drop:drops!credits_drop_id_fkey(id, title, type), entry:entries!credits_entry_id_fkey(id, payload)")
        .eq("user_id", userId as string).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as MadeRow[];
    },
  });
}

function useCreated(userId: string | undefined, handle: string) {
  return useQuery({
    queryKey: qk.profileTab(handle, "created"),
    enabled: !!userId,
    queryFn: async (): Promise<CreatedRow[]> => {
      const { data, error } = await getSupabase().from("entries")
        .select("id, payload, votes_count, drop:drops!entries_drop_id_fkey(id, title, type)")
        .eq("author_id", userId as string).eq("status", "published").order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []) as unknown as CreatedRow[];
    },
  });
}

function EntryRows({ rows, kind }: { rows: { id: string; entryId: string; text: string; dropTitle: string; meta: string }[]; kind: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.id}>
          <Link href={`/e/${row.entryId}`} data-testid="profile-item" data-kind={kind} className="flex min-h-16 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-serif text-[1rem] font-semibold">{row.text}</span>
              <span className="block truncate text-caption text-ink-2">{row.dropTitle}</span>
            </span>
            <Chip>{row.meta}</Chip>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Profile. `/u/me` resolves to the signed-in account, or invites a signed-out visitor to join. */
export function ProfileScreen({ handle }: { handle: string }) {
  const router = useRouter();
  const session = useSession();
  const sheet = useAuthSheet();
  const { toast, toastError } = useToast();
  const isMeAlias = handle === "me";
  const resolved = isMeAlias ? session.profile?.handle ?? "" : handle.toLowerCase();
  const profileQuery = useProfile(resolved);
  const profile = resolved === "" ? null : profileQuery.data;
  const isSelf = !!profile && profile.id === session.userId;
  const isHost = !!profile && profile.kind !== "fan";
  const [tab, setTab] = useState<Tab | null>(null);
  const active: Tab = tab ?? (isHost ? "drops" : "made-real");

  const following = useIsFollowing(profile?.id);
  const toggleFollow = useToggleFollow();
  const [followers, setFollowers] = useState<number | null>(null);
  const made = useMadeReal(profile?.id, resolved);
  const created = useCreated(profile?.id, resolved);
  const owned = useDrops("all", { ownerId: profile?.id ?? "00000000-0000-0000-0000-000000000000", limit: 30 });

  if (isMeAlias && session.status === "loading") return <ScreenSkeleton />;
  if (isMeAlias && session.status === "signed_out") {
    return (
      <div className="px-gutter py-6">
        <EmptyState testId="profile-signed-out" title="Your profile starts with one tap" body="Vote, enter or remix and everything you help make real collects here."
          action={<Button size="sm" variant="secondary" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
      </div>
    );
  }
  if (profileQuery.isLoading || (isMeAlias && resolved === "")) return <ScreenSkeleton />;
  if (profileQuery.isError) return <div className="px-gutter py-6"><ErrorState error={profileQuery.error} onRetry={() => void profileQuery.refetch()} /></div>;
  if (!profile) {
    return (
      <div className="px-gutter py-6">
        <EmptyState title="Nobody has this handle" body="Check the spelling, or search in Discover." action={<LinkButton href="/discover" variant="secondary" size="sm">Open Discover</LinkButton>} />
      </div>
    );
  }

  const isFollowing = following.data ?? false;
  const onFollow = () =>
    toggleFollow.mutate(profile.id, {
      onSuccess: (result) => setFollowers(result.followers_count),
      onError: toastError,
    });
  const onLogout = async () => {
    try {
      await logOut();
      toast("Logged out.");
      router.push("/");
    } catch (e) {
      toastError(e);
    }
  };

  const tabs: { value: Tab; label: string; testId: string }[] = [
    ...(isHost ? [{ value: "drops" as const, label: "Drops", testId: "profile-tab-drops" }] : []),
    { value: "made-real", label: "Made real", testId: "profile-tab-made-real" },
    { value: "created", label: "Created", testId: "profile-tab-created" },
  ];

  return (
    <div className="flex flex-col gap-4 pb-6" data-testid="profile-page">
      <header className="flex flex-col gap-3 px-gutter pt-2">
        <div className="flex items-center gap-4">
          <Avatar name={profile.display_name} avatar={profile.avatar} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 font-serif text-title"><span className="truncate">{profile.display_name}</span>{profile.verified ? <VerifiedTick /> : null}</h1>
            <p data-testid="profile-handle" className="truncate text-body text-ink-2">@{profile.handle}</p>
          </div>
        </div>
        {profile.demo_note ? <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">{profile.demo_note}</p> : null}
        {profile.bio ? <p className="text-body">{profile.bio}</p> : null}
        <p className="flex gap-4 text-body">
          <span><span data-testid="followers-count" className="nums font-semibold">{formatCount(followers ?? profile.followers_count)}</span> <span className="text-ink-2">followers</span></span>
          <span><span className="nums font-semibold">{formatCount(profile.following_count)}</span> <span className="text-ink-2">following</span></span>
          {profile.city ? <span className="truncate text-ink-2">{profile.city}</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          {isSelf ? (
            <>
              {isHost ? <LinkButton href="/insights" variant="secondary" size="sm">Insights</LinkButton> : null}
              <LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>
              <Button variant="tertiary" size="sm" onClick={() => void onLogout()} data-testid="logout">Log out</Button>
            </>
          ) : (
            <Button size="sm" variant={isFollowing ? "secondary" : "primary"} loading={toggleFollow.isPending} aria-pressed={isFollowing} onClick={onFollow} data-testid="follow-button">
              {isFollowing ? "Following" : "Follow"}
            </Button>
          )}
        </div>
      </header>

      <UnderlineTabs label="Profile sections" value={active} onChange={setTab} options={tabs} />

      <div className="px-gutter">
        {active === "drops" ? (
          owned.isLoading ? <SkeletonRows rows={2} /> : (owned.data ?? []).length === 0 ? (
            <EmptyState title="No Drops yet" body={isSelf ? "Open one and let people create with you." : "When they open a Drop, it shows up here."} />
          ) : <div className="flex flex-col gap-3">{(owned.data ?? []).map((drop) => <DropCard key={drop.id} drop={drop} />)}</div>
        ) : active === "made-real" ? (
          made.isLoading ? <SkeletonRows rows={2} /> : made.isError ? <ErrorState error={made.error} onRetry={() => void made.refetch()} /> : (made.data ?? []).length === 0 ? (
            <EmptyState title="Nothing made real yet" body={isSelf ? "When a Drop you shaped becomes real, your credit lands here." : "Credits for things they helped make real land here."} />
          ) : (
            <EntryRows kind="made-real" rows={(made.data ?? []).filter((r) => r.drop && r.entry).map((r) => ({
              id: r.id, entryId: r.entry!.id, text: entryText(r.drop!.type, r.entry!.payload), dropTitle: r.drop!.title,
              meta: `${Number(r.share_pct).toLocaleString("en", { maximumFractionDigits: 1 })}% credit`,
            }))} />
          )
        ) : created.isLoading ? <SkeletonRows rows={2} /> : created.isError ? <ErrorState error={created.error} onRetry={() => void created.refetch()} /> : (created.data ?? []).length === 0 ? (
          <EmptyState title="No entries yet" body={isSelf ? "Enter a live Drop: your entries collect here." : "Their entries collect here."} action={isSelf ? <LinkButton href="/create" variant="secondary" size="sm">Find a Drop</LinkButton> : undefined} />
        ) : (
          <EntryRows kind="created" rows={(created.data ?? []).filter((r) => r.drop).map((r) => ({
            id: r.id, entryId: r.id, text: entryText(r.drop!.type, r.payload), dropTitle: r.drop!.title, meta: `${formatCount(r.votes_count)} ${r.votes_count === 1 ? "vote" : "votes"}`,
          }))} />
        )}
      </div>
    </div>
  );
}
