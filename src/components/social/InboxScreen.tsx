"use client";

import clsx from "clsx";
import { AtSign, Bell, Clock, Droplet, GitFork, Heart, MessageCircle, Trophy, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Avatar, formatCount, timeAgo } from "@/components/ui/Bits";
import { Button, buttonClass } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useIsFollowing, useMarkNotifications, useNotifications, useToggleFollow } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import { notificationLine } from "@/lib/realtime/useNotificationChannel";
import { useToast } from "@/components/ui/Toast";
import type { NotificationKind, NotificationWithContext } from "@/lib/types";
import { useNow } from "@/lib/useNow";

const ICONS: Record<NotificationKind, LucideIcon> = {
  follow: UserPlus, like: Heart, comment: MessageCircle, remix: GitFork, vote_milestone: Droplet, drop_live: Bell,
  drop_closing: Clock, winner: Trophy, made_real: Trophy, credit: Trophy, mention: AtSign,
};

function hrefOf(n: NotificationWithContext): string {
  if (n.kind === "follow" && n.actor) return `/u/${n.actor.handle}`;
  if (n.kind === "made_real" || n.kind === "credit" || n.kind === "winner") return n.entry_id ? `/e/${n.entry_id}` : n.drop_id ? `/d/${n.drop_id}` : "/";
  if (n.entry_id && n.kind !== "drop_closing" && n.kind !== "drop_live") return `/e/${n.entry_id}`;
  if (n.drop_id) return `/d/${n.drop_id}`;
  return n.actor ? `/u/${n.actor.handle}` : "/";
}

/**
 * Activity grouped the Instagram way (UX audit #21): likes on the same thing, remixes of the same
 * entry and new followers fold into one row, "@a and 3 others liked your entry". Everything else
 * stays one row per notification. Groups keep the position of their newest item.
 */
type Group = { key: string; head: NotificationWithContext; members: NotificationWithContext[] };

function groupKey(n: NotificationWithContext): string {
  if (n.kind === "like") return `like:${String(n.data.target_kind ?? "")}:${String(n.data.target_id ?? n.data.comment_id ?? n.entry_id ?? n.drop_id ?? n.id)}`;
  if (n.kind === "remix") return `remix:${n.entry_id ?? n.id}`;
  if (n.kind === "follow") return "follow";
  return n.id;
}

function groupItems(items: NotificationWithContext[]): Group[] {
  const groups = new Map<string, Group>();
  for (const n of items) {
    const key = groupKey(n);
    const group = groups.get(key);
    if (group) group.members.push(n);
    else groups.set(key, { key, head: n, members: [n] });
  }
  return [...groups.values()];
}

function whoOf(members: NotificationWithContext[]): { line: string; actors: NonNullable<NotificationWithContext["actor"]>[] } {
  const actors: NonNullable<NotificationWithContext["actor"]>[] = [];
  for (const m of members) if (m.actor && !actors.some((a) => a.id === m.actor?.id)) actors.push(m.actor);
  const others = actors.length - 1;
  if (actors.length === 0) return { line: "Someone", actors };
  const first = `@${actors[0].handle}`;
  return { line: others <= 0 ? first : others === 1 ? `${first} and @${actors[1].handle}` : `${first} and ${others} others`, actors };
}

/** "Follow back" on a follow row, when you don't follow them yet. */
function FollowBack({ personId, handle }: { personId: string; handle: string }) {
  const following = useIsFollowing(personId);
  const toggle = useToggleFollow();
  const { toastError } = useToast();
  if (following.data !== false) return null;
  return (
    <Button size="sm" variant="primary" className="shrink-0" loading={toggle.isPending} data-testid="inbox-follow-back"
      aria-label={`Follow @${handle} back`} onClick={() => toggle.mutate(personId, { onError: toastError })}>
      Follow back
    </Button>
  );
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Made real is a celebration, not a row (DESIGN §8). */
function Celebration({ n, now, onOpen }: { n: NotificationWithContext; now: number | null; onOpen: () => void }) {
  const title = (typeof n.data.drop_title === "string" ? n.data.drop_title : n.drop?.title) ?? "A Drop you shaped";
  const proof = typeof n.data.proof_text === "string" ? n.data.proof_text : typeof n.data.text === "string" ? n.data.text : null;
  const unread = n.read_at === null;
  const participants = typeof n.data.participants === "number" ? n.data.participants : null;
  return (
    <Link href={hrefOf(n)} onClick={onOpen} data-testid="notification-item" data-kind={n.kind} data-unread={unread}
      className="relative flex flex-col gap-2 overflow-hidden rounded-card bg-seal-soft p-4 shadow-[inset_0_0_0_1.5px_var(--win-line)]">
      <div className="flex items-start gap-3">
        <Stamp size={48} />
        <span className="min-w-0 flex-1">
          <span className="block text-micro uppercase text-win">It&rsquo;s real now</span>
          <span className="block font-serif text-heading">{title}</span>
          {proof ? <span className="mt-1 line-clamp-2 block text-body text-ink-2">{proof}</span> : <span className="mt-1 block text-body text-ink-2">You helped make this.</span>}
        </span>
        {unread ? <span aria-label="Unread" className="mt-1 h-2 w-2 shrink-0 rounded-pill bg-ink" /> : null}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <span className="font-hand text-hand text-seal">we did that</span>
          {participants !== null ? <span className="nums text-chip">you + {formatCount(Math.max(participants - 1, 0))} fans</span> : null}
        </span>
        <span className={buttonClass({ variant: "primary", size: "sm", className: "pointer-events-none" })}>See it</span>
      </div>
      {now ? <span className="text-caption text-ink-2">{timeAgo(n.created_at, now)}</span> : null}
    </Link>
  );
}

function Row({ group, now, onOpen }: { group: Group; now: number | null; onOpen: () => void }) {
  const n = group.head;
  const unread = group.members.some((m) => m.read_at === null);
  const data = { ...n.data, drop_title: n.data.drop_title ?? n.drop?.title };
  const Icon = ICONS[n.kind] ?? Bell;
  const celebratory = n.kind === "winner" || n.kind === "credit";
  const who = whoOf(group.members);
  const line = group.members.length > 1 && n.actor
    ? notificationLine(n.kind, data, "\u0000").replace("@\u0000", who.line)
    : notificationLine(n.kind, data, n.actor?.handle);
  const single = who.actors.length === 1 ? who.actors[0] : null;
  const me = useSession().profile?.handle;
  return (
    <div className={clsx("flex min-h-16 items-center gap-2 rounded-field pr-3", unread ? "bg-surface shadow-1" : "", celebratory && "shadow-[inset_0_0_0_1.5px_var(--win-line)]")}>
      <Link href={group.members.length > 1 && n.kind === "follow" && me ? `/u/${me}` : hrefOf(n)} onClick={onOpen} data-testid="notification-item" data-kind={n.kind} data-unread={unread}
        data-count={group.members.length} className={clsx("flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-field py-2.5 pl-3", !unread && "active:bg-surface")}>
        <span className="relative shrink-0">
          {who.actors.length > 1 ? (
            <span aria-hidden className="relative block h-10 w-10">
              <Avatar name={who.actors[1].display_name} avatar={who.actors[1].avatar} size={28} className="absolute right-0 top-0" />
              <Avatar name={who.actors[0].display_name} avatar={who.actors[0].avatar} size={28} className="absolute bottom-0 left-0 shadow-[0_0_0_2px_var(--paper)]" />
            </span>
          ) : n.actor ? <Avatar name={n.actor.display_name} avatar={n.actor.avatar} size={40} /> : (
            <span aria-hidden className={clsx("flex h-10 w-10 items-center justify-center rounded-well bg-raised", celebratory ? "text-win" : "text-ink")}><Icon size={20} strokeWidth={1.75} /></span>
          )}
          {n.actor ? <span aria-hidden className={clsx("absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-pill bg-raised shadow-[0_0_0_2px_var(--paper)]", n.kind === "like" ? "text-heat" : "text-ink")}><Icon size={11} strokeWidth={2.25} fill={n.kind === "like" ? "currentColor" : "none"} /></span> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className={clsx("line-clamp-2 block text-body", unread && "font-semibold")}>{line}</span>
          {now ? <span className="block text-caption text-ink-2">{timeAgo(n.created_at, now)}</span> : null}
        </span>
        {unread ? <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-pill bg-ink" /> : null}
      </Link>
      {n.kind === "follow" && single ? <FollowBack personId={single.id} handle={single.handle} /> : null}
    </div>
  );
}

/** Inbox: Today / Earlier, made-real moments as celebrations. Opening one marks it read. */
export function InboxScreen() {
  const { status } = useSession();
  const sheet = useAuthSheet();
  const now = useNow(60_000);
  const list = useNotifications();
  const mark = useMarkNotifications();
  const items = list.data ?? [];
  const unread = items.filter((n) => n.read_at === null).length;

  // A made-real notification shown here counts as "got it" on the stage (seen_at).
  const unseen = items.filter((n) => n.kind === "made_real" && n.seen_at === null).map((n) => n.id);
  const sent = useRef(new Set<string>());
  const unseenKey = unseen.join(",");
  const { mutate } = mark;
  useEffect(() => {
    const ids = unseenKey === "" ? [] : unseenKey.split(",").filter((id) => !sent.current.has(id));
    if (ids.length === 0) return;
    for (const id of ids) sent.current.add(id);
    mutate({ ids, as: "seen" });
  }, [unseenKey, mutate]);

  const today = now ? startOfDay(now) : null;
  const groups = today === null ? [{ label: "Latest", items }] : [
    { label: "Today", items: items.filter((n) => new Date(n.created_at).getTime() >= today) },
    { label: "Earlier", items: items.filter((n) => new Date(n.created_at).getTime() < today) },
  ].filter((g) => g.items.length > 0);

  const open = (members: NotificationWithContext[]) => () => {
    const ids = members.filter((m) => m.read_at === null).map((m) => m.id);
    if (ids.length > 0) mark.mutate({ ids, as: "read" });
  };

  return (
    <div className="flex flex-col gap-2">
      <ScreenHeader title="Inbox" caption={unread > 0 ? `${unread} new` : undefined} action={unread > 0 ? (
        <Button variant="tertiary" size="sm" loading={mark.isPending} onClick={() => mark.mutate({ ids: null, as: "read" })} data-testid="inbox-mark-all">Mark all read</Button>
      ) : undefined} />
      <div className="flex flex-col gap-5 px-gutter">
        {status === "loading" || (status === "signed_in" && list.isLoading) ? <SkeletonRows rows={5} /> : status === "signed_out" ? (
          <EmptyState title="Nothing yet" body="Join, then vote or enter: remixes, wins and the made-real moment arrive here." action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
        ) : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : items.length === 0 ? (
          <EmptyState title="Nothing yet" body="Vote, enter or remix: what happens next arrives here." action={<Link href="/discover" className={buttonClass({ variant: "secondary", size: "sm" })} data-testid="inbox-find-drop">Find a Drop</Link>} />
        ) : (
          groups.map((group) => (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-2">
              <h2 className="text-micro uppercase text-ink-2">{group.label}</h2>
              <ul className="flex flex-col gap-2">
                {groupItems(group.items).map((g) => (
                  <li key={g.key}>
                    {g.head.kind === "made_real" ? <Celebration n={g.head} now={now} onOpen={open([g.head])} /> : <Row group={g} now={now} onOpen={open(g.members)} />}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
