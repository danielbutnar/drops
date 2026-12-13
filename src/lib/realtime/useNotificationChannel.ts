"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import { useSession } from "@/lib/auth/session";
import { useToast } from "@/components/ui/Toast";
import type { NotificationKind } from "@/lib/types";

type Incoming = {
  id: string;
  kind: NotificationKind;
  drop_id: string | null;
  entry_id: string | null;
  data: Record<string, unknown>;
};

/** One line per kind. Kept here so the toast and the inbox row say the same thing. */
export function notificationLine(kind: NotificationKind, data: Record<string, unknown>, actor?: string | null): string {
  const who = actor ? `@${actor}` : "Someone";
  const title = typeof data.drop_title === "string" ? data.drop_title : typeof data.title === "string" ? data.title : "a Drop";
  switch (kind) {
    case "follow": return `${who} followed you`;
    case "like": return `${who} liked your ${data.target_kind === "comment" ? "comment" : data.target_kind === "drop" ? "Drop" : "entry"}`;
    case "comment": return `${who} commented: ${typeof data.excerpt === "string" ? data.excerpt : ""}`.trim();
    case "remix": return `${who} remixed your entry in ${title}`;
    case "vote_milestone": return `Your entry reached ${String(data.votes ?? "")} votes in ${title}`.replace("  ", " ");
    case "drop_live": return `${who} opened a Drop: ${title}`;
    case "drop_closing":
      if (data.stage === "ended") return `${title} is over. ${typeof data.result === "string" ? data.result : ""}`.trim();
      return data.stage === "final_started" ? `The final is on: ${title}. One vote each.` : data.stage === "finalist" ? `You're a finalist in ${title}` : `${title} is closing soon`;
    case "winner": return `Your entry won ${title}`;
    case "made_real": return `You helped make this. It's real now: ${title}`;
    case "credit": return `You're credited in ${title}`;
    case "mention": return `${who} mentioned you`;
  }
}

/**
 * The signed-in user's private channel (`user:<id>`, event `notification`, broadcast by a
 * database trigger; realtime.messages RLS lets a user receive only their own topic). On
 * arrival: refresh the inbox and unread badge, show a toast (the made-real one is the
 * celebration), and mark the made-real notification as seen so the stage can count
 * "N phones got it". Mounted once, in <Providers>.
 *
 * Fallback: the unread badge also polls (useUnreadCount), so a dropped channel costs
 * immediacy, not correctness.
 */
export function useNotificationChannel(): void {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;
    const supabase = getSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      // Private channels authorise with the user's JWT.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`user:${userId}`, { config: { private: true } })
        .on("broadcast", { event: "notification" }, (message) => {
          const n = message.payload as Incoming;
          if (!n?.id || !n.kind) return;
          void queryClient.invalidateQueries({ queryKey: qk.notifications(userId) });
          if (n.kind === "made_real") {
            const title = typeof n.data?.drop_title === "string" ? n.data.drop_title : "";
            toast({ tone: "celebration", message: title, href: n.drop_id ? `/d/${n.drop_id}` : "/inbox" });
            if (typeof navigator !== "undefined") navigator.vibrate?.(30);
            void supabase.rpc("mark_notifications_seen", { p_ids: [n.id] }).then(() => undefined);
            if (n.drop_id) void queryClient.invalidateQueries({ queryKey: qk.drop(n.drop_id) });
          } else {
            toast(notificationLine(n.kind, n.data ?? {}));
          }
        })
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, queryClient, toast]);
}
