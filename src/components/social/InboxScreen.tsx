"use client";

import Link from "next/link";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Avatar, timeAgo } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useMarkNotifications, useNotifications } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import { notificationLine } from "@/lib/realtime/useNotificationChannel";
import type { NotificationWithContext } from "@/lib/types";
import { useNow } from "@/lib/useNow";

function hrefOf(n: NotificationWithContext): string {
  if (n.kind === "follow" && n.actor) return `/u/${n.actor.handle}`;
  if (n.entry_id && n.kind !== "made_real" && n.kind !== "drop_closing" && n.kind !== "drop_live") return `/e/${n.entry_id}`;
  if (n.drop_id) return `/d/${n.drop_id}`;
  return n.actor ? `/u/${n.actor.handle}` : "/";
}

/** Inbox: every notification, newest first. Opening one marks it read. */
export function InboxScreen() {
  const { status } = useSession();
  const sheet = useAuthSheet();
  const now = useNow(60_000);
  const list = useNotifications();
  const mark = useMarkNotifications();
  const items = list.data ?? [];
  const unread = items.filter((n) => n.read_at === null).length;

  return (
    <div className="flex flex-col gap-2">
      <ScreenHeader title="Inbox" action={unread > 0 ? (
        <Button variant="tertiary" size="sm" loading={mark.isPending} onClick={() => mark.mutate({ ids: null, as: "read" })} data-testid="inbox-mark-all">Mark all read</Button>
      ) : undefined} />
      <div className="px-gutter">
        {status === "loading" || (status === "signed_in" && list.isLoading) ? <SkeletonRows rows={5} /> : status === "signed_out" ? (
          <EmptyState title="Nothing yet" body="Join, then vote or enter: remixes, wins and the made-real moment arrive here." action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
        ) : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : items.length === 0 ? (
          <EmptyState title="Nothing yet" body="Vote, enter or remix: what happens next arrives here." />
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((n) => {
              const isUnread = n.read_at === null;
              const data = { ...n.data, drop_title: n.data.drop_title ?? n.drop?.title };
              return (
                <li key={n.id}>
                  <Link href={hrefOf(n)} data-testid="notification-item" data-kind={n.kind} data-unread={isUnread}
                    onClick={() => { if (isUnread) mark.mutate({ ids: [n.id], as: "read" }); }}
                    className={`flex min-h-16 items-center gap-3 rounded-field p-3 ${n.kind === "made_real" ? "bg-seal-soft" : isUnread ? "bg-surface shadow-1" : "bg-sunken"}`}>
                    {n.kind === "made_real" ? <Stamp size={40} /> : n.actor ? <Avatar name={n.actor.display_name} avatar={n.actor.avatar} size={40} /> : <span aria-hidden className="art h-10 w-10 shrink-0 rounded-pill" data-type={n.drop?.type} />}
                    <span className="min-w-0 flex-1">
                      <span className={`block text-body ${isUnread ? "font-semibold" : ""}`}>{notificationLine(n.kind, data, n.actor?.handle)}</span>
                      {now ? <span className="block text-caption text-ink-2">{timeAgo(n.created_at, now)}</span> : null}
                    </span>
                    {isUnread ? <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-pill bg-ink" /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
