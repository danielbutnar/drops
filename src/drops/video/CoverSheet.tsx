"use client";

/** The owner posts a live Drop as a short video (or back as its art card), from the Drop page. */
import { Clapperboard } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { audioSchema } from "@/drops/types/shared/audio";
import { useSetDropCover } from "@/lib/api/video";
import { DropCoverPicker } from "./DropCoverPicker";
import { videoCoverOf, type DropCoverValue } from "./model";

type SheetDrop = { id: string; title: string; brief: string; cover?: unknown; config?: unknown };

export function CoverButton({ drop }: { drop: SheetDrop }) {
  const [open, setOpen] = useState(false);
  const hasVideo = videoCoverOf(drop) !== null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="drop-cover-edit"
        className="inline-flex h-11 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
        <Clapperboard size={16} aria-hidden />{hasVideo ? "Change the video" : "Post it as a video"}
      </button>
      {open ? <CoverSheet drop={drop} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function CoverSheet({ drop, onClose }: { drop: SheetDrop; onClose: () => void }) {
  const { toast, toastError } = useToast();
  const save = useSetDropCover(drop.id);
  const current = videoCoverOf(drop);
  const [value, setValue] = useState<DropCoverValue>({ kind: "post" });
  const [busy, setBusy] = useState(false);
  const audio = audioSchema.safeParse((drop.config as { audio?: unknown } | null | undefined)?.audio);
  const track = audio.success ? { title: audio.data.title, artist: audio.data.artist } : null;
  const unchanged = value.kind === "post" && !current;

  return (
    <Sheet tall testId="cover-sheet" title="Post it as a video" caption={drop.title} onClose={onClose}
      footer={
        <Button block loading={save.isPending} disabled={busy || unchanged} data-testid="cover-save"
          onClick={() => save.mutate(value, {
            onSuccess: (saved) => {
              const cleared = videoCoverOf(saved)?.cleared ?? false;
              toast(value.kind === "post" ? "Back to the art card." : cleared ? "Your Drop now plays as a video." : "Saved. Only you see the video until it's checked.");
              onClose();
            },
            onError: toastError,
          })}>
          {value.kind === "post" ? (current ? "Use the art card" : "Pick a video first") : "Post the video"}
        </Button>
      }>
      <DropCoverPicker initialMode="video" value={value} onChange={setValue} track={track} texts={[drop.title, drop.brief]} onBusyChange={setBusy} />
    </Sheet>
  );
}
