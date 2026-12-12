"use client";

import clsx from "clsx";
import { Ban, EyeOff, Flag, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { entryText, getDropType } from "@/drops/registry";
import {
  REPORT_REASONS, useBlockUser, useDeleteComment, useDeleteEntry, useEditEntry, useHideEntry, useMyBlocks, useReport,
  type ReportTarget,
} from "@/lib/api/social2";
import { useSession } from "@/lib/auth/session";
import type { CommentTarget, CommentWithAuthor, DropWithOwner, EntryWithAuthor, ProfileLite } from "@/lib/types";

/**
 * The "…" menus (UX audit #8, Instagram/TikTok convention): on your own entry Edit (words only,
 * while nobody has voted) and Delete; on your own comment Delete; on anyone else's entry, comment
 * or profile Report and Block. Destructive steps ask first and say what happens.
 */

export function MoreButton({ label, onClick, onArt = false, className, testId = "more-button" }: {
  label: string; onClick: () => void; onArt?: boolean; className?: string; testId?: string;
}) {
  return (
    <button type="button" aria-label={label} aria-haspopup="dialog" onClick={onClick} data-testid={testId}
      className={clsx("flex h-11 w-11 shrink-0 items-center justify-center rounded-pill", onArt ? "bg-art-chip text-cream" : "text-ink-2 active:bg-sunken", className)}>
      <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

type Action = { label: string; icon: ReactNode; danger?: boolean; testId: string; onSelect: () => void; hint?: string };

function ActionList({ actions }: { actions: Action[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {actions.map((a) => (
        <li key={a.testId}>
          <button type="button" onClick={a.onSelect} data-testid={a.testId}
            className={clsx("flex min-h-14 w-full items-center gap-3 rounded-field px-4 py-3 text-left", a.danger ? "bg-warn-soft text-warn" : "bg-sunken text-ink")}>
            <span className="shrink-0">{a.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-label">{a.label}</span>
              {a.hint ? <span className="block text-caption text-ink-2">{a.hint}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ConfirmSheet({ title, body, confirm, pending, onConfirm, onClose, testId }: {
  title: string; body: string; confirm: string; pending: boolean; onConfirm: () => void; onClose: () => void; testId: string;
}) {
  return (
    <Sheet title={title} onClose={onClose} testId={testId}
      footer={(
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant="tertiary" className="flex-1 bg-warn-soft text-warn" loading={pending} onClick={onConfirm} data-testid="confirm-action">{confirm}</Button>
        </div>
      )}>
      <p className="text-body text-ink-2">{body}</p>
    </Sheet>
  );
}

function ReportSheet({ kind, id, what, onClose }: { kind: ReportTarget; id: string; what: string; onClose: () => void }) {
  const report = useReport();
  const { toast, toastError } = useToast();
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const send = () => {
    if (!reason) return;
    const text = detail.trim() ? `${reason}: ${detail.trim()}` : reason;
    report.mutate({ kind, id, reason: text.slice(0, 500) }, {
      onSuccess: () => { toast("Thanks for telling us. We'll take a look."); onClose(); },
      onError: toastError,
    });
  };
  return (
    <Sheet title={`Report ${what}`} caption="Only the Drops team sees who reported it. When several people report the same post, it's hidden until someone reviews it." onClose={onClose} testId="report-sheet"
      footer={<Button block disabled={!reason} loading={report.isPending} onClick={send} data-testid="report-submit">Send report</Button>}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-label">What&rsquo;s wrong with it?</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r} className={clsx("flex min-h-12 items-center gap-3 rounded-field px-4 py-2", reason === r ? "bg-ink text-paper" : "bg-sunken text-ink")}>
            <input type="radio" name="report-reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="h-5 w-5 accent-[var(--ink)]" data-testid="report-reason" />
            <span className="text-body">{r}</span>
          </label>
        ))}
        {reason ? (
          <label className="mt-2 flex flex-col gap-1.5">
            <span className="text-caption text-ink-2">Anything else we should know? (optional)</span>
            <textarea rows={2} maxLength={300} value={detail} onChange={(e) => setDetail(e.target.value)} data-testid="report-detail"
              className="resize-none rounded-field bg-sunken px-4 py-3 text-body shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-focus focus:outline-none" />
          </label>
        ) : null}
      </fieldset>
    </Sheet>
  );
}

function BlockSheet({ person, blocked, onClose }: { person: ProfileLite; blocked: boolean; onClose: () => void }) {
  const block = useBlockUser();
  const { toast, toastError } = useToast();
  const go = () => block.mutate({ userId: person.id, block: !blocked }, {
    onSuccess: (r) => { toast(r.blocked ? `@${person.handle} is blocked.` : `@${person.handle} is unblocked.`); onClose(); },
    onError: toastError,
  });
  return blocked ? (
    <ConfirmSheet testId="block-sheet" title={`Unblock @${person.handle}?`} body="Their entries and comments show up for you again. They won't be told."
      confirm="Unblock" pending={block.isPending} onConfirm={go} onClose={onClose} />
  ) : (
    <ConfirmSheet testId="block-sheet" title={`Block @${person.handle}?`}
      body="You won't see their entries or comments, and you stop following each other. They won't be told. You can unblock them from their profile."
      confirm="Block" pending={block.isPending} onConfirm={go} onClose={onClose} />
  );
}

// --- entry ------------------------------------------------------------------------------------------

/** Text fields of an entry a person may change after posting (never picks, colours or shapes). */
const EDITABLE: Record<string, string> = {
  line: "Your line", title: "Title", name: "Name", note: "Note", reason: "Why", why: "Why", scene: "The scene",
};

function editableKeys(payload: Record<string, unknown>): string[] {
  return Object.keys(EDITABLE).filter((key) => typeof payload[key] === "string");
}

function EditEntrySheet({ drop, entry, onClose }: { drop: DropWithOwner; entry: EntryWithAuthor; onClose: () => void }) {
  const edit = useEditEntry();
  const { toast, toastError } = useToast();
  const keys = editableKeys(entry.payload);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => [k, String(entry.payload[k] ?? "")])));
  const [caption, setCaption] = useState(entry.caption ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const changed = keys.some((k) => values[k] !== entry.payload[k]) || caption.trim() !== (entry.caption ?? "");

  const save = () => {
    setProblem(null);
    const payload = { ...entry.payload, ...Object.fromEntries(keys.map((k) => [k, values[k].trim()])) };
    const type = getDropType(drop.type);
    const parsed = type?.entrySchema.safeParse(payload);
    if (parsed && !parsed.success) {
      setProblem("Something in there doesn't fit this Drop. Check the words and try again.");
      return;
    }
    edit.mutate({ entryId: entry.id, dropId: drop.id, parentId: entry.parent_id ?? null, payload: parsed?.success ? (parsed.data as Record<string, unknown>) : payload, caption: caption.trim() || null, texts: [...keys.map((k) => values[k]), caption] }, {
      onSuccess: (r) => {
        if (r.held) { setProblem("Held for a quick check: those words weren't saved. Try saying it another way."); return; }
        if (r.review) { toast(`Saved. Waiting for @${drop.owner.handle}'s review again.`); onClose(); return; }
        toast("Entry updated.");
        onClose();
      },
      onError: toastError,
    });
  };

  return (
    <Sheet title="Edit entry" caption="You can change the words until someone votes for it." onClose={onClose} testId="edit-entry"
      footer={<Button block disabled={!changed || keys.some((k) => values[k].trim() === "")} loading={edit.isPending} onClick={save} data-testid="edit-entry-save">Save</Button>}>
      <div className="flex flex-col gap-4">
        {keys.map((key) => (
          <label key={key} className="flex flex-col gap-1.5">
            <span className="text-label">{EDITABLE[key]}</span>
            <textarea rows={key === "line" || key === "title" || key === "name" ? 2 : 3} maxLength={key === "line" || key === "title" || key === "name" ? 120 : 400}
              value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} data-testid={`edit-entry-${key}`}
              className="resize-none rounded-field bg-sunken px-4 py-3 text-body shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-focus focus:outline-none" />
          </label>
        ))}
        <label className="flex flex-col gap-1.5">
          <span className="text-label">Caption (optional)</span>
          <textarea rows={2} maxLength={280} value={caption} onChange={(e) => setCaption(e.target.value)} data-testid="edit-entry-caption"
            className="resize-none rounded-field bg-sunken px-4 py-3 text-body shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-focus focus:outline-none" />
        </label>
        {problem ? <p role="status" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">{problem}</p> : null}
      </div>
    </Sheet>
  );
}

type EntryView = "menu" | "edit" | "delete" | "hide" | "report" | "block" | null;

/** "…" on the entry page. */
export function EntryMenu({ drop, entry }: { drop: DropWithOwner; entry: EntryWithAuthor }) {
  const router = useRouter();
  const { userId } = useSession();
  const blocks = useMyBlocks();
  const del = useDeleteEntry();
  const hide = useHideEntry();
  const { toast, toastError } = useToast();
  const [view, setView] = useState<EntryView>(null);
  const mine = userId !== null && entry.author_id === userId;
  const ownsDrop = userId !== null && drop.owner_id === userId && !mine;
  const inResult = drop.winner_entry_id === entry.id || (drop.final_shortlist ?? []).includes(entry.id);
  const editable = mine && entry.votes_count === 0 && drop.status === "live" && drop.phase === "open"
    && editableKeys(entry.payload).length > 0;
  const blocked = (blocks.data ?? []).includes(entry.author_id);
  const what = `this ${getDropType(drop.type)?.noun ?? "entry"}`;
  const close = () => setView(null);

  const actions: Action[] = mine ? [
    ...(editable ? [{ label: "Edit", hint: "Change the words. Possible until someone votes for it.", icon: <Pencil size={20} aria-hidden />, testId: "entry-edit", onSelect: () => setView("edit") }] : []),
    ...(!inResult ? [{ label: "Delete", hint: entry.votes_count > 0 ? "Its votes go back to the people who gave them." : undefined, icon: <Trash2 size={20} aria-hidden />, danger: true, testId: "entry-delete", onSelect: () => setView("delete") }] : []),
  ] : [
    { label: "Report", icon: <Flag size={20} aria-hidden />, testId: "entry-report", onSelect: () => setView("report") },
    ...(ownsDrop && !inResult ? [{ label: "Hide from my Drop", hint: "Only you will still see it.", icon: <EyeOff size={20} aria-hidden />, testId: "entry-hide", onSelect: () => setView("hide") }] : []),
    { label: blocked ? `Unblock @${entry.author.handle}` : `Block @${entry.author.handle}`, icon: <Ban size={20} aria-hidden />, danger: !blocked, testId: "entry-block", onSelect: () => setView("block") },
  ];
  if (actions.length === 0 && mine) {
    actions.push({ label: "It's part of the result", hint: "Winners and finalists stay, so the credits stay true.", icon: <Flag size={20} aria-hidden />, testId: "entry-locked", onSelect: close });
  }

  return (
    <>
      <MoreButton label="More options for this entry" onClick={() => setView("menu")} testId="entry-more" />
      {view === "menu" ? (
        <Sheet title={mine ? "Your entry" : `@${entry.author.handle}'s entry`} caption={entryText(drop.type, entry.payload)} onClose={close} testId="entry-menu">
          <ActionList actions={actions} />
        </Sheet>
      ) : null}
      {view === "edit" ? <EditEntrySheet drop={drop} entry={entry} onClose={close} /> : null}
      {view === "delete" ? (
        <ConfirmSheet testId="entry-delete-confirm" title="Delete this entry?"
          body={`It disappears from the Drop and from your profile${entry.votes_count > 0 ? `, and its ${entry.votes_count === 1 ? "vote goes" : `${entry.votes_count} votes go`} back to the people who gave them` : ""}. Remixes of it keep you in their credits. This can't be undone.`}
          confirm="Delete" pending={del.isPending} onClose={close}
          onConfirm={() => del.mutate({ entryId: entry.id, dropId: drop.id }, {
            onSuccess: () => { toast("Entry deleted."); router.replace(`/d/${drop.id}`); },
            onError: (e) => { close(); toastError(e); },
          })} />
      ) : null}
      {view === "hide" ? (
        <ConfirmSheet testId="entry-hide-confirm" title="Hide this entry?" body="It leaves your Drop's entries and the feed, and its votes stop counting. The author still sees it."
          confirm="Hide" pending={hide.isPending} onClose={close}
          onConfirm={() => hide.mutate({ entryId: entry.id, dropId: drop.id }, {
            onSuccess: () => { toast("Entry hidden."); router.replace(`/d/${drop.id}`); },
            onError: (e) => { close(); toastError(e); },
          })} />
      ) : null}
      {view === "report" ? <ReportSheet kind="entry" id={entry.id} what={what} onClose={close} /> : null}
      {view === "block" ? <BlockSheet person={entry.author} blocked={blocked} onClose={close} /> : null}
    </>
  );
}

// --- comment ----------------------------------------------------------------------------------------

/** "…" on one comment. */
export function CommentMenu({ comment, kind, targetId }: { comment: CommentWithAuthor; kind: CommentTarget; targetId: string }) {
  const { userId } = useSession();
  const blocks = useMyBlocks();
  const del = useDeleteComment(kind, targetId);
  const { toast, toastError } = useToast();
  const [view, setView] = useState<"menu" | "delete" | "report" | "block" | null>(null);
  const mine = userId !== null && comment.author_id === userId;
  const blocked = (blocks.data ?? []).includes(comment.author_id);
  const close = () => setView(null);
  const actions: Action[] = mine
    ? [{ label: "Delete", icon: <Trash2 size={20} aria-hidden />, danger: true, testId: "comment-delete", onSelect: () => setView("delete") }]
    : [
        { label: "Report", icon: <Flag size={20} aria-hidden />, testId: "comment-report", onSelect: () => setView("report") },
        { label: blocked ? `Unblock @${comment.author.handle}` : `Block @${comment.author.handle}`, icon: <Ban size={20} aria-hidden />, danger: !blocked, testId: "comment-block", onSelect: () => setView("block") },
      ];
  return (
    <>
      <MoreButton label={`More options for @${comment.author.handle}'s comment`} onClick={() => setView("menu")} testId="comment-more" className="-mr-2 -mt-2" />
      {view === "menu" ? (
        <Sheet title={mine ? "Your comment" : `@${comment.author.handle}'s comment`} caption={comment.body.slice(0, 80)} onClose={close} testId="comment-menu">
          <ActionList actions={actions} />
        </Sheet>
      ) : null}
      {view === "delete" ? (
        <ConfirmSheet testId="comment-delete-confirm" title="Delete this comment?" body="It disappears for everyone. This can't be undone."
          confirm="Delete" pending={del.isPending} onClose={close}
          onConfirm={() => del.mutate(comment.id, {
            onSuccess: () => { toast("Comment deleted."); close(); },
            onError: (e) => { close(); toastError(e); },
          })} />
      ) : null}
      {view === "report" ? <ReportSheet kind="comment" id={comment.id} what="this comment" onClose={close} /> : null}
      {view === "block" ? <BlockSheet person={comment.author} blocked={blocked} onClose={close} /> : null}
    </>
  );
}

// --- profile ----------------------------------------------------------------------------------------

/** "…" on someone else's profile, and the blocked notice. */
export function ProfileMenu({ person }: { person: ProfileLite }) {
  const blocks = useMyBlocks();
  const [view, setView] = useState<"menu" | "report" | "block" | null>(null);
  const blocked = (blocks.data ?? []).includes(person.id);
  const close = () => setView(null);
  return (
    <>
      <MoreButton label={`More options for @${person.handle}`} onClick={() => setView("menu")} testId="profile-more" className="bg-surface text-ink shadow-1" />
      {view === "menu" ? (
        <Sheet title={`@${person.handle}`} onClose={close} testId="profile-menu">
          <ActionList actions={[
            { label: "Report account", icon: <Flag size={20} aria-hidden />, testId: "profile-report", onSelect: () => setView("report") },
            { label: blocked ? "Unblock" : "Block", hint: blocked ? undefined : "You won't see their entries or comments.", icon: <Ban size={20} aria-hidden />, danger: !blocked, testId: "profile-block", onSelect: () => setView("block") },
          ]} />
        </Sheet>
      ) : null}
      {view === "report" ? <ReportSheet kind="profile" id={person.id} what={`@${person.handle}`} onClose={close} /> : null}
      {view === "block" ? <BlockSheet person={person} blocked={blocked} onClose={close} /> : null}
    </>
  );
}

/** Shown on a profile you blocked: what that means, and the way back. */
export function BlockedNotice({ person }: { person: ProfileLite }) {
  const blocks = useMyBlocks();
  const [open, setOpen] = useState(false);
  if (!(blocks.data ?? []).includes(person.id)) return null;
  return (
    <div role="status" data-testid="profile-blocked" className="mx-gutter flex items-center gap-3 rounded-field bg-sunken px-4 py-3">
      <Ban size={18} aria-hidden className="shrink-0 text-ink-2" />
      <p className="min-w-0 flex-1 text-caption text-ink-2">You blocked @{person.handle}. Their entries and comments are hidden for you.</p>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-testid="profile-unblock">Unblock</Button>
      {open ? <BlockSheet person={person} blocked onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
