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
import { useMarkNotifications, useNotifications } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import { notificationLine } from "@/lib/realtime/useNotificationChannel";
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
      className="relative flex flex-col gap-2 overflow-hidden rounded-card bg-seal-soft p-4 shadow-[inset_0_0_0_1.5px_var(--volt-30)]">
      <div className="flex items-start gap-3">
        <Stamp size={48} />
        <span className="min-w-0 flex-1">
          <span className="block text-micro uppercase text-volt">It&rsquo;s real now</span>
          <span className="block font-serif text-heading">{title}</span>
          {proof ? <span className="mt-1 line-clamp-2 block text-body text-ink-2">{proof}</span> : <span className="mt-1 block text-body text-ink-2">You helped make this.</span>}
        </span>
        {unread ? <span aria-label="Unread" className="mt-1 h-2 w-2 shrink-0 rounded-pill bg-heat" /> : null}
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

function Row({ n, now, onOpen }: { n: NotificationWithContext; now: number | null; onOpen: () => void }) {
  const unread = n.read_at === null;
  const data = { ...n.data, drop_title: n.data.drop_title ?? n.drop?.title };
  const Icon = ICONS[n.kind] ?? Bell;
  const celebratory = n.kind === "winner" || n.kind === "credit";
  return (
    <Link href={hrefOf(n)} onClick={onOpen} data-testid="notification-item" data-kind={n.kind} data-unread={unread}
      className={clsx("flex min-h-16 items-center gap-3 rounded-field px-3 py-2.5", unread ? "bg-surface shadow-1" : "active:bg-surface", celebratory && "shadow-[inset_0_0_0_1.5px_var(--volt-30)]")}>
      <span className="relative shrink-0">
        {n.actor ? <Avatar name={n.actor.display_name} avatar={n.actor.avatar} size={40} /> : (
          <span aria-hidden className={clsx("flex h-10 w-10 items-center justify-center rounded-well bg-raised", celebratory ? "text-volt" : "text-ink")}><Icon size={20} strokeWidth={1.75} /></span>
        )}
        {n.actor ? <span aria-hidden className={clsx("absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-pill bg-raised shadow-[0_0_0_2px_var(--paper)]", n.kind === "like" ? "text-heat" : "text-ink")}><Icon size={11} strokeWidth={2.25} fill={n.kind === "like" ? "currentColor" : "none"} /></span> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={clsx("line-clamp-2 block text-body", unread && "font-semibold")}>{notificationLine(n.kind, data, n.actor?.handle)}</span>
        {now ? <span className="block text-caption text-ink-2">{timeAgo(n.created_at, now)}</span> : null}
      </span>
      {unread ? <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-pill bg-heat" /> : null}
    </Link>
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

  const open = (n: NotificationWithContext) => () => { if (n.read_at === null) mark.mutate({ ids: [n.id], as: "read" }); };

  return (
    <div className="flex flex-col gap-2">
      <ScreenHeader title="Inbox" caption={unread > 0 ? `${unread} new` : undefined} action={unread > 0 ? (
        <Button variant="tertiary" size="sm" loading={mark.isPending} onClick={() => mark.mutate({ ids: null, as: "read" })} data-testid="inbox-mark-all">Mark all read</Button>
      ) : undefined} />
      <div className="flex flex-col gap-5 px-gutter">
        {status === "loading" || (status === "signed_in" && list.isLoading) ? <SkeletonRows rows={5} /> : status === "signed_out" ? (
          <EmptyState title="Nothing yet" body="Join, then vote or enter: remixes, wins and the made-real moment arrive here." action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
        ) : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : items.length === 0 ? (
          <EmptyState title="Nothing yet" body="Vote, enter or remix: what happens next arrives here." />
        ) : (
          groups.map((group) => (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-2">
              <h2 className="text-micro uppercase text-ink-2">{group.label}</h2>
              <ul className="flex flex-col gap-2">
                {group.items.map((n) => (
                  <li key={n.id}>
                    {n.kind === "made_real" ? <Celebration n={n} now={now} onOpen={open(n)} /> : <Row n={n} now={now} onOpen={open(n)} />}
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
