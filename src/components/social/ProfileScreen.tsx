"use client";

import clsx from "clsx";
import { ArrowLeft, Check, Info, Menu, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountFooter, SecureBanner, SecureRow } from "@/components/auth/AccountNotices";
import { goBack } from "@/components/auth/back";
import { PhotoPicker } from "@/components/auth/PhotoPicker";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { BlockedNotice, ProfileMenu } from "@/components/social/ContentMenu";
import { typeLabel } from "@/components/social/FeedCards";
import { artProps, isDemoConcept, shareLink } from "@/components/social/social-utils";
import { Avatar, UnderlineTabs, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { DeskDropGrid } from "@/components/ui/DeskDropCard";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton, Skeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { EntryPreview } from "@/drops/components/EntryRender";
import { entryText } from "@/drops/registry";
import { useDrops } from "@/lib/api/drops";
import { formatPct } from "@/lib/api/feed";
import { useAuthorEntries, useFollowList, useMoments, useUpdateProfile, type EntryWithDrop, type Moment } from "@/lib/api/profile";
import { useIsFollowing, useProfile, useToggleFollow } from "@/lib/api/social";
import { useMyBlocks } from "@/lib/api/social2";
import { useSession } from "@/lib/auth/session";
import { qk } from "@/lib/query/keys";
import type { AvatarParams, DropWithOwner, Profile } from "@/lib/types";

type Tab = "made-real" | "created" | "drops" | "remixed";

const ROLE: Record<Moment["role"], string> = {
  winner: "Winner", chain: "In the chain", remixed: "Remixed", entered: "Entered", voted: "Voted",
};

function roleTag(m: Moment): string {
  return m.sharePct !== null ? `${ROLE[m.role]} · ${formatPct(m.sharePct)}` : ROLE[m.role];
}

function Tag({ children, volt = false }: { children: React.ReactNode; volt?: boolean }) {
  return <span className={clsx("inline-flex h-6 shrink-0 items-center rounded-tag px-2 text-micro uppercase shadow-[inset_0_0_0_1.5px_var(--line-2)]", volt && "text-volt shadow-[inset_0_0_0_1.5px_var(--volt)]")}>{children}</span>;
}

/** The first moment, big: the made line in Display with the fan's words in Volt. */
function FeaturedMoment({ moment, isSelf }: { moment: Moment; isSelf: boolean }) {
  const { drop, winner } = moment;
  const line = winner ? entryText(drop.type, winner.payload) : drop.title;
  const others = Math.max(drop.participants_count - 1, 0);
  return (
    <Link href={winner ? `/e/${winner.id}` : `/d/${drop.id}`} data-testid="moment-card" data-featured="true" {...artProps(drop)}
      className="art relative flex flex-col gap-3 overflow-hidden rounded-card p-4 shadow-1">
      <span aria-hidden className="absolute inset-0 -z-0 bg-paper opacity-70" />
      <div className="relative flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-micro uppercase">{typeLabel(drop.type)} &middot; {drop.title}</p>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-tag bg-volt px-2 py-1 font-display text-[15px] leading-4 text-volt-ink"><Check size={14} strokeWidth={3} aria-hidden />Made real</span>
      </div>
      <p className="relative font-display text-display-m text-volt [text-wrap:balance]">{line}</p>
      <p className="relative line-clamp-3 pr-16 text-body">{drop.made_real?.text ?? "It's real now."}</p>
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="font-hand text-hand text-seal">we did that</span>
          <span className="nums text-chip">{isSelf ? `you + ${formatCount(others)} fans` : `${formatCount(drop.participants_count)} fans`}</span>
        </span>
        <Tag volt={moment.role === "winner"}>{roleTag(moment)}</Tag>
      </div>
      <span className="absolute -bottom-3 -right-3 flex h-[88px] w-[88px] items-center justify-center rounded-pill bg-paper opacity-90"><Stamp size={80} /></span>
    </Link>
  );
}

function MomentTile({ moment }: { moment: Moment }) {
  const { drop, winner } = moment;
  return (
    <Link href={winner ? `/e/${winner.id}` : `/d/${drop.id}`} data-testid="moment-card" className="flex flex-col gap-2 rounded-card bg-surface p-2 shadow-1">
      <div className="relative aspect-[4/5] overflow-hidden rounded-field">
        {winner ? <EntryPreview drop={drop} entry={winner} author={winner.author} /> : <div {...artProps(drop)} className="art h-full w-full" />}
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-tag bg-volt px-1.5 py-0.5 font-display text-[13px] leading-4 text-volt-ink"><Check size={12} strokeWidth={3} aria-hidden />Made real</span>
        <span className="absolute -bottom-1 -right-1 flex h-12 w-12 items-center justify-center rounded-pill bg-paper"><Stamp size={40} /></span>
      </div>
      <p className="line-clamp-2 px-1 text-label">{drop.made_real?.text ?? drop.title}</p>
      <div className="flex items-center justify-between gap-1 px-1 pb-1">
        <Tag volt={moment.role === "winner"}>{roleTag(moment)}</Tag>
        <span className="nums truncate font-mono text-[11px] text-ink-2">{formatCount(drop.participants_count, { compact: true })} fans</span>
      </div>
    </Link>
  );
}

/** Entry tile: the type's Preview at 4:5, the words as text, wins carry the stamp. */
function EntryTile({ entry, kind }: { entry: EntryWithDrop; kind: string }) {
  const { drop } = entry;
  const won = drop.winner_entry_id === entry.id && (drop.status === "closed" || drop.status === "made_real");
  return (
    <Link href={`/e/${entry.id}`} data-testid="profile-item" data-kind={kind} data-entry-id={entry.id}
      className={clsx("flex flex-col gap-2 rounded-card bg-surface p-2 shadow-1", won && "shadow-[inset_0_0_0_1.5px_var(--volt)]")}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-field">
        <EntryPreview drop={drop} entry={entry} author={entry.author} />
        {won && drop.status === "made_real" ? <span className="absolute -bottom-1 -right-1 flex h-12 w-12 items-center justify-center rounded-pill bg-paper"><Stamp size={40} /></span> : null}
      </div>
      <p className="line-clamp-2 px-1 text-label">{entryText(drop.type, entry.payload)}</p>
      <div className="flex items-center justify-between gap-1 px-1 pb-1">
        {won ? <Tag volt>Winner</Tag> : entry.parentHandle ? <span className="truncate text-caption text-ink-2">remix of @{entry.parentHandle}</span> : <span className="truncate text-caption text-ink-2">{drop.title}</span>}
        <span className="nums shrink-0 font-mono text-[11px] text-ink-2">{formatCount(entry.votes_count, { compact: true })} votes</span>
      </div>
    </Link>
  );
}

function DropTile({ drop }: { drop: DropWithOwner }) {
  return (
    <Link href={`/d/${drop.id}`} data-testid="profile-item" data-kind="drop" className="flex flex-col gap-2">
      <div {...artProps(drop)} className="art relative flex aspect-[4/5] flex-col justify-between rounded-card p-3 shadow-1">
        <span className="self-start rounded-tag bg-ink px-1.5 py-0.5 font-display text-[13px] leading-4 text-paper">{typeLabel(drop.type)}</span>
        {drop.status === "made_real" ? <span className="absolute right-2 top-2 flex h-12 w-12 items-center justify-center rounded-pill bg-paper"><Stamp size={40} /></span> : null}
        <span className="scrim-b -mx-3 -mb-3 rounded-b-card px-3 pb-3 pt-8 font-display text-[22px] leading-[22px]">{drop.title}</span>
      </div>
      <p className="truncate px-1 text-caption text-ink-2">
        {drop.status === "made_real" ? "Made real" : drop.status === "live" ? "Live" : drop.status === "finalists" ? "Finalists" : "Closed"} &middot; {formatCount(drop.participants_count, { compact: true })} fans
      </p>
    </Link>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

function GridSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="grid grid-cols-2 gap-3">
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/5] rounded-card" />)}
    </div>
  );
}

function FollowSheet({ profileId, handle, which, onClose }: { profileId: string; handle: string; which: "followers" | "following"; onClose: () => void }) {
  const list = useFollowList(profileId, handle, which);
  return (
    <Sheet title={which === "followers" ? "Followers" : "Following"} caption={`@${handle}`} onClose={onClose} testId="follow-list">
      {list.isLoading ? <SkeletonRows rows={4} /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (list.data ?? []).length === 0 ? (
        <EmptyState title={which === "followers" ? "No followers yet" : "Not following anyone yet"} />
      ) : (
        <ul className="flex flex-col gap-1">
          {(list.data ?? []).map((p) => (
            <li key={p.id}>
              <Link href={`/u/${p.handle}`} onClick={onClose} data-testid="follow-list-item" className="flex min-h-14 items-center gap-3 rounded-field px-2 py-2 active:bg-sunken">
                <Avatar name={p.display_name} avatar={p.avatar} size={40} />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-label"><span className="truncate">{p.display_name}</span>{p.verified ? <VerifiedTick /> : null}</span>
                  <span className="block truncate text-caption text-ink-2">@{p.handle} &middot; {p.kind}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

const fieldClass = "w-full rounded-field bg-sunken px-4 text-body shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-volt focus:outline-none";

/** Edit name, bio and city. The words pass the AI precheck first; held words are not saved. */
function EditProfileSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { toast, toastError } = useToast();
  const update = useUpdateProfile();
  const queryClient = useQueryClient();
  const [avatar, setAvatar] = useState<AvatarParams | null>(profile.avatar as AvatarParams | null);
  const [name, setName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [city, setCity] = useState(profile.city ?? "");
  const [held, setHeld] = useState(false);
  const save = () => {
    setHeld(false);
    update.mutate({ id: profile.id, handle: profile.handle, display_name: name, bio, city }, {
      onSuccess: (result) => {
        if (result.held) { setHeld(true); return; }
        toast("Profile saved.");
        onClose();
      },
      onError: (e) => toastError(e),
    });
  };
  return (
    <Sheet title="Edit profile" caption={`@${profile.handle}`} onClose={onClose} testId="edit-profile"
      footer={<Button block loading={update.isPending} onClick={save} data-testid="edit-profile-save">Save</Button>}>
      <div className="flex flex-col gap-4">
        {/* The photo saves on its own (after the AI check); the fields below save with Save. */}
        <PhotoPicker name={name || profile.handle} avatar={avatar} kind={profile.kind} size={88}
          label={profile.kind === "fan" ? "Add a photo" : "Add a photo or logo"}
          onChange={(next) => {
            setAvatar(next);
            void queryClient.invalidateQueries({ queryKey: qk.profile(profile.handle) });
            void queryClient.invalidateQueries({ queryKey: ["me"] });
          }} />
        <label className="flex flex-col gap-1.5">
          <span className="text-label">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} data-testid="edit-profile-name" className={clsx(fieldClass, "h-12")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="flex justify-between text-label"><span>Bio</span><span className="nums font-mono text-[12px] text-ink-2">{bio.length}/160</span></span>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} rows={3} data-testid="edit-profile-bio" className={clsx(fieldClass, "resize-none py-3")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-label">City</span>
          <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={40} data-testid="edit-profile-city" className={clsx(fieldClass, "h-12")} />
        </label>
        {held ? (
          <p role="status" data-testid="edit-profile-held" className="flex items-start gap-2 rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">
            <Info size={16} strokeWidth={1.75} aria-hidden className="mt-px shrink-0" />Held for a quick check: those words weren&rsquo;t saved. Try saying it another way.
          </p>
        ) : null}
        <p className="text-caption text-ink-2">Your handle stays @{profile.handle}.</p>
        <SecureRow profileId={profile.id} />
      </div>
    </Sheet>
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
  const [list, setList] = useState<"followers" | "following" | null>(null);
  const [editing, setEditing] = useState(false);

  const following = useIsFollowing(profile?.id);
  const blocks = useMyBlocks();
  const blocked = !!profile && (blocks.data ?? []).includes(profile.id);
  const toggleFollow = useToggleFollow();
  const [followOverride, setFollowOverride] = useState<{ following: boolean; followers: number } | null>(null);
  const moments = useMoments(profile?.id, resolved);
  const created = useAuthorEntries(profile?.id, resolved, "created");
  const remixed = useAuthorEntries(profile?.id, resolved, "remixed");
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

  const madeCount = moments.data?.length ?? null;
  const ownedDrops = (owned.data ?? []).filter((d) => d.owner_id === profile.id);
  const defaultTab: Tab = (madeCount ?? 0) > 0 ? "made-real" : isHost && ownedDrops.length > 0 ? "drops" : "created";
  const active: Tab = tab ?? defaultTab;
  const isFollowing = followOverride?.following ?? following.data ?? false;
  const followers = followOverride?.followers ?? profile.followers_count;

  const onFollow = () => {
    const before = { following: isFollowing, followers };
    setFollowOverride({ following: !isFollowing, followers: Math.max(followers + (isFollowing ? -1 : 1), 0) });
    toggleFollow.mutate(profile.id, {
      onSuccess: (result) => setFollowOverride({ following: result.following, followers: result.followers_count }),
      onError: (e) => { setFollowOverride(before); toastError(e); },
    });
  };
  const onShare = async () => {
    const outcome = await shareLink({ path: `/u/${profile.handle}`, title: `${profile.display_name} on Drops`, text: isSelf ? "What I helped make real, on Drops" : `${profile.display_name} on Drops`, userId: session.userId });
    if (outcome === "copied") toast("Link copied.");
    if (outcome === "failed") toast("Couldn't share from this browser. Copy the address bar instead.");
  };

  const tabs: { value: Tab; label: string; testId: string }[] = [
    { value: "made-real", label: madeCount ? `Made real ${madeCount}` : "Made real", testId: "profile-tab-made-real" },
    { value: "created", label: "Created", testId: "profile-tab-created" },
    { value: "drops", label: "Drops", testId: "profile-tab-drops" },
    { value: "remixed", label: "Remixed", testId: "profile-tab-remixed" },
  ];
  const momentList = moments.data ?? [];

  return (
    <div className="flex flex-col gap-4 pb-6" data-testid="profile-page">
      <div className="flex items-center gap-2 px-gutter pt-2">
        {/* Your own profile is a tab root (no Back, settings behind ≡); others' go back in-app or home. */}
        {isSelf ? null : (
          <button type="button" onClick={() => goBack(router, "/")} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface shadow-1">
            <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        <p data-testid="profile-handle" className="min-w-0 flex-1 truncate font-display text-title normal-case">@{profile.handle}</p>
        {isSelf ? (
          <Link href="/settings" aria-label="Settings" data-testid="settings-open" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink">
            <Menu size={24} strokeWidth={1.75} aria-hidden />
          </Link>
        ) : (
          <>
            {session.userId !== null ? <ProfileMenu person={profile} /> : null}
            <button type="button" onClick={() => void onShare()} aria-label="Share profile" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface shadow-1">
              <Share2 size={20} strokeWidth={1.75} aria-hidden />
            </button>
          </>
        )}
      </div>

      {isSelf ? <SecureBanner profileId={profile.id} className="mx-gutter" /> : null}
      <header className="flex flex-col gap-3 px-gutter">
        <div className="flex items-center gap-4">
          <span className={clsx("shrink-0 rounded-pill p-[3px]", (madeCount ?? 0) > 0 ? "shadow-[0_0_0_2px_var(--volt)]" : "shadow-[0_0_0_2px_var(--line-2)]")}>
            <Avatar name={profile.display_name} avatar={profile.avatar} size={84} />
          </span>
          <dl className="grid flex-1 grid-cols-3 gap-1">
            <div className="flex flex-col">
              <dt className="order-2 text-caption text-ink-2">made real</dt>
              <dd data-testid="profile-made-real-count" className="nums font-serif text-numeral text-volt">{formatCount(madeCount)}</dd>
            </div>
            <button type="button" onClick={() => setList("followers")} className="flex flex-col text-left">
              <span data-testid="followers-count" className="nums font-serif text-numeral">{formatCount(followers, { compact: true })}</span>
              <span className="text-caption text-ink-2">followers</span>
            </button>
            <button type="button" onClick={() => setList("following")} className="flex flex-col text-left">
              <span className="nums font-serif text-numeral">{formatCount(profile.following_count, { compact: true })}</span>
              <span className="text-caption text-ink-2">following</span>
            </button>
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex min-w-0 items-center gap-1.5 font-serif text-title normal-case"><span className="truncate">{profile.display_name}</span>{profile.verified ? <VerifiedTick /> : null}</h1>
          <Tag>{profile.kind}</Tag>
          {isDemoConcept(profile) ? <Tag>demo concept</Tag> : null}
        </div>
        {profile.bio ? <p className="text-body">{profile.bio}{profile.city ? <span className="text-ink-2"> &middot; {profile.city}</span> : null}</p> : profile.city ? <p className="text-body text-ink-2">{profile.city}</p> : null}
        {profile.demo_note ? (
          <p className="flex items-start gap-2 rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">
            <Info size={16} strokeWidth={1.75} aria-hidden className="mt-px shrink-0" />{profile.demo_note}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {isSelf ? (
            <>
              {/* Instagram: Edit and Share. Artists and brands get Open a Drop as a third, quiet action
                  (PRODUCT_MODEL §5: never only in Settings). Log out and Insights live in /settings. */}
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)} data-testid="edit-profile-open" className="flex-1">Edit profile</Button>
              <Button variant="secondary" size="sm" onClick={() => void onShare()} data-testid="share-profile" className="flex-1">Share profile</Button>
              {profile.kind !== "fan" ? (
                <LinkButton href="/open" variant="tertiary" size="sm" data-testid="profile-open-drop" className="w-full">Open a Drop</LinkButton>
              ) : null}
              <AccountFooter profileId={profile.id} className="w-full pt-1" />
            </>
          ) : blocked ? null : (
            <Button size="sm" variant={isFollowing ? "secondary" : "primary"} aria-pressed={isFollowing} onClick={onFollow} data-testid="follow-button"
              icon={isFollowing ? <Check size={16} strokeWidth={2.5} aria-hidden /> : undefined} className="min-w-36">
              {isFollowing ? "Following" : "Follow"}
            </Button>
          )}
        </div>
      </header>

      {!isSelf ? <BlockedNotice person={profile} /> : null}
      <UnderlineTabs label="Profile sections" value={active} onChange={setTab} options={tabs} />

      <div className="px-gutter">
        {active === "made-real" ? (
          moments.isLoading ? <GridSkeleton /> : moments.isError ? <ErrorState error={moments.error} onRetry={() => void moments.refetch()} /> : momentList.length === 0 ? (
            <EmptyState title="Nothing made real yet" body={isSelf ? "Vote, enter or remix: when a Drop you shaped becomes real, it lands here." : "When a Drop they shaped becomes real, it lands here."}
              action={isSelf ? <LinkButton href="/?tab=live" variant="secondary" size="sm">Find a live Drop</LinkButton> : undefined} />
          ) : (
            <div className="flex flex-col gap-3">
              <FeaturedMoment moment={momentList[0]} isSelf={isSelf} />
              {momentList.length > 1 ? <Grid>{momentList.slice(1).map((m) => <MomentTile key={m.drop.id} moment={m} />)}</Grid> : null}
            </div>
          )
        ) : active === "created" ? (
          created.isLoading ? <GridSkeleton /> : created.isError ? <ErrorState error={created.error} onRetry={() => void created.refetch()} /> : (created.data ?? []).length === 0 ? (
            <EmptyState title="No entries yet" body={isSelf ? "Enter a live Drop: your entries collect here." : "Their entries collect here."} action={isSelf ? <LinkButton href="/create" variant="secondary" size="sm">Find a Drop</LinkButton> : undefined} />
          ) : <Grid>{(created.data ?? []).map((e) => <EntryTile key={e.id} entry={e} kind="created" />)}</Grid>
        ) : active === "remixed" ? (
          remixed.isLoading ? <GridSkeleton /> : remixed.isError ? <ErrorState error={remixed.error} onRetry={() => void remixed.refetch()} /> : (remixed.data ?? []).length === 0 ? (
            <EmptyState title="No remixes yet" body={isSelf ? "Remix an entry you love: the original author stays in the credits." : "Their remixes collect here."} />
          ) : <Grid>{(remixed.data ?? []).map((e) => <EntryTile key={e.id} entry={e} kind="remixed" />)}</Grid>
        ) : owned.isLoading ? <GridSkeleton /> : ownedDrops.length === 0 ? (
          <EmptyState title="No Drops yet" body={isSelf ? "Open one and let people create with you." : "When they open a Drop, it shows up here."} action={isSelf ? <LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton> : undefined} />
        ) : <DeskDropGrid drops={ownedDrops} testId="profile-item"><Grid>{ownedDrops.map((d) => <DropTile key={d.id} drop={d} />)}</Grid></DeskDropGrid>}
      </div>

      {editing && isSelf ? <EditProfileSheet profile={profile} onClose={() => setEditing(false)} /> : null}
      {list ? <FollowSheet profileId={profile.id} handle={profile.handle} which={list} onClose={() => setList(null)} /> : null}
    </div>
  );
}
