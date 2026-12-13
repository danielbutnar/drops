"use client";

/**
 * "Remind me when it ends". What happens, exactly: the person gets a note in their Drops inbox
 * when the Drop closes or is made real (a row in drop_reminders; a trigger writes the
 * notification), and can add the closing time to their own calendar (.ics or Google Calendar),
 * which reminds them the way their calendar does. Drops sends no email.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, CalendarPlus } from "lucide-react";
import { useState } from "react";
import { shareOrigin } from "@/clip/share";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { useNow } from "@/lib/useNow";
import { getSupabase } from "@/lib/supabase/browser";
import { googleCalendarUrl, icsOf, type CalendarEvent } from "@/share/calendar";

type DropLite = { id: string; title: string; closes_at: string | null };

export function RemindMe({ drop, className }: { drop: DropLite; className?: string }) {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const { toast, toastError } = useToast();
  const [busy, setBusy] = useState(false);
  const key = ["drop-reminder", userId, drop.id] as const;
  const mine = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("drop_reminders").select("drop_id").eq("drop_id", drop.id).eq("user_id", userId as string).maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
  const on = mine.data === true;
  const now = useNow(60_000);
  const when = drop.closes_at && now !== null && Date.parse(drop.closes_at) > now ? drop.closes_at : null;

  const toggle = async () => {
    setBusy(true);
    try {
      const { userId: uid } = await ensureAccount();
      const supabase = getSupabase();
      if (on) {
        const { error } = await supabase.from("drop_reminders").delete().eq("drop_id", drop.id).eq("user_id", uid);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("drop_reminders").upsert({ drop_id: drop.id, user_id: uid }, { onConflict: "user_id,drop_id", ignoreDuplicates: true });
        if (error) throw error;
        toast("Done. We'll tell you here when it's over.");
      }
      await queryClient.invalidateQueries({ queryKey: ["drop-reminder"] });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const event: CalendarEvent | null = when
    ? { uid: drop.id, title: drop.title, startsAt: when, url: `${shareOrigin()}/d/${drop.id}?utm_source=calendar&utm_medium=reminder`, details: "Voting ends. Open the Drop to see the result." }
    : null;
  const downloadIcs = () => {
    if (!event) return;
    const url = URL.createObjectURL(new Blob([icsOf(event)], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "drops-reminder.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <div data-testid="remind-me" data-on={on} className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={on ? "tertiary" : "secondary"} loading={busy} aria-pressed={on} data-testid="remind-toggle"
          icon={on ? <BellRing size={16} strokeWidth={1.75} aria-hidden /> : <Bell size={16} strokeWidth={1.75} aria-hidden />} onClick={() => void toggle()}>
          {on ? "We'll remind you" : "Remind me when it ends"}
        </Button>
        {event ? (
          <>
            <Button size="sm" variant="tertiary" data-testid="remind-ics" icon={<CalendarPlus size={16} strokeWidth={1.75} aria-hidden />} onClick={downloadIcs}>Add to calendar</Button>
            <a href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer" data-testid="remind-google" className="inline-flex h-11 items-center px-1 text-chip text-ink-2 underline">Google Calendar</a>
          </>
        ) : null}
      </div>
      <p className="mt-1.5 text-caption text-ink-2">We&rsquo;ll tell you in Drops when it&rsquo;s over{event ? " · Add to your calendar" : ""}. We don&rsquo;t send email.</p>
    </div>
  );
}
