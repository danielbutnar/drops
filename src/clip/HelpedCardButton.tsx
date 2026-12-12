"use client";

import { Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlanAndLook } from "@/clip/ClipStudio";
import { renderCard } from "@/clip/engine/card";
import { clipEntryText, randomRefCode } from "@/clip/engine/plan";
import { shareFile } from "@/clip/share";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useClipSource } from "@/lib/api/clip";
import { useSession } from "@/lib/auth/session";
import type { DropStatus } from "@/lib/types";

/**
 * "SHARE MY CARD": the 1080×1920 "I helped make this" PNG. The card is drawn as soon as the
 * celebration shows, so the tap goes straight to the share sheet (iOS only opens it inside
 * the tap). Every share writes a `shares` row (helped_card) whose ref code is on the card.
 */
export default function HelpedCardButton({ winnerId, dropId, status, participants, madeRealText }: {
  winnerId: string;
  dropId: string;
  status: DropStatus;
  participants: number;
  madeRealText: string | null;
}) {
  const { userId, profile } = useSession();
  const { toast, toastError } = useToast();
  const { source } = useClipSource(winnerId);
  const [refCode] = useState(randomRefCode);
  // The polled status is the truth; the cached Drop row may predate "made real".
  const live = useMemo(() => (source ? { ...source, drop: { ...source.drop, status } } : null), [source, status]);
  const { plan, look } = usePlanAndLook(live, "winner_clip", refCode);
  const [file, setFile] = useState<File | null>(null);
  const shared = useRef(false);

  useEffect(() => {
    if (!plan || !look || !source) return;
    let alive = true;
    void renderCard(plan, look, {
      viewerHandle: profile?.handle ?? null,
      participants,
      madeRealText,
      winnerText: clipEntryText(source.drop.type, source.entry.payload),
    }).then((blob) => {
      if (alive) setFile(new File([blob], `drops-i-helped-make-this.png`, { type: "image/png" }));
    }, (error: unknown) => {
      console.warn("helped card failed", error);
    });
    return () => {
      alive = false;
    };
  }, [plan, look, source, profile?.handle, participants, madeRealText]);

  const share = async () => {
    if (!file || !source) return;
    const firstShare = !shared.current;
    shared.current = true;
    try {
      const outcome = await shareFile({
        file,
        target: { kind: "helped_card", dropId, entryId: winnerId, userId },
        refCode,
        firstShare,
        text: `I helped make this: "${clipEntryText(source.drop.type, source.entry.payload)}".`,
        title: source.drop.title,
      });
      if (!outcome.cancelled && outcome.channel !== "web_share") toast(outcome.copied ? "Card saved. Link copied." : "Card saved.");
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <Button block data-testid="share-card" loading={!file} icon={<Share2 size={20} strokeWidth={1.75} aria-hidden />} onClick={() => void share()}>
      Share my card
    </Button>
  );
}
