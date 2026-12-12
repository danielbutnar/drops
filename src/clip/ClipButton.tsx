"use client";

import { Clapperboard } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

// The engine (canvas, WebAudio, WebCodecs, the muxer) loads only when a clip is opened.
const ClipStudio = dynamic(() => import("@/clip/ClipStudio").then((m) => m.ClipStudio), {
  ssr: false,
  loading: () => <div className="mx-auto aspect-[9/16] w-full max-w-[300px] animate-skeleton rounded-card bg-sunken" />,
});

/**
 * "Make a clip" for an entry: opens the clip studio in a sheet. Drop it next to the share
 * button on the entry page and on the winner of a closed or made-real Drop.
 */
export function ClipButton({ entryId, label = "Make a clip", variant = "secondary", size = "sm", block = false, winner = false }: {
  entryId: string;
  label?: string;
  variant?: "primary" | "secondary" | "tertiary";
  size?: "lg" | "sm";
  block?: boolean;
  winner?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} block={block} data-testid="clip-open" icon={<Clapperboard size={18} strokeWidth={1.75} aria-hidden />} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open ? (
        <Sheet title={winner ? "The winner clip" : "Your clip"} caption="9:16 with its own beat, credits and your link" onClose={() => setOpen(false)} testId="clip-sheet" tall>
          <ClipStudio entryId={entryId} />
        </Sheet>
      ) : null}
    </>
  );
}
