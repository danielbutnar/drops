"use client";

import { Copy, Download, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CLIP_H, CLIP_W, drawInvitePoster } from "@/clip/engine/draw";
import { prepareLook, type ClipLook } from "@/clip/engine/look";
import { isDemoConcept } from "@/clip/engine/plan";
import { canShareFile, shareOrigin } from "@/clip/share";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { DropWithOwner } from "@/lib/types";

function slug(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "drop";
}

function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png_failed"))), "image/png"));
  return new File([blob], name, { type: "image/png" });
}

/**
 * "Invite your fans" (N-20): the owner's share kit for a Drop. The link (copy), a QR to print
 * or project, and a 1080×1920 poster for stories, all pointing at the Drop page, where the
 * first tap joins. Files are drawn ahead so a tap shares at once.
 */
export default function InviteKit({ drop }: { drop: DropWithOwner }) {
  const { toast, toastError } = useToast();
  const link = `${shareOrigin()}/d/${drop.id}`;
  const preview = useRef<HTMLCanvasElement | null>(null);
  const [look, setLook] = useState<ClipLook | null>(null);
  const [poster, setPoster] = useState<File | null>(null);
  const [qrFile, setQrFile] = useState<File | null>(null);

  useEffect(() => {
    let alive = true;
    void prepareLook(drop.type, drop.owner?.handle ?? "", link).then((next) => alive && setLook(next));
    return () => {
      alive = false;
    };
  }, [drop.type, drop.owner?.handle, link]);

  useEffect(() => {
    if (!look) return;
    let alive = true;
    const canvas = document.createElement("canvas");
    canvas.width = CLIP_W;
    canvas.height = CLIP_H;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    drawInvitePoster(ctx, look, {
      title: drop.title,
      brief: drop.brief,
      ownerName: drop.owner?.display_name ?? "Drops",
      dropType: drop.type,
      link: link.replace(/^https?:\/\//, ""),
      isLiveReal: drop.is_live_real === true,
      demoConcept: isDemoConcept(drop),
    });
    const small = preview.current?.getContext("2d");
    if (small && preview.current) small.drawImage(canvas, 0, 0, preview.current.width, preview.current.height);
    void canvasFile(canvas, `drops-${slug(drop.title)}-poster.png`).then((f) => alive && setPoster(f), () => {});
    // The QR alone, black on white with its quiet zone, for print and slides.
    if (look.qr) {
      const { cells, count } = look.qr;
      const cell = 24;
      const q = document.createElement("canvas");
      q.width = (count + 8) * cell;
      q.height = q.width;
      const qctx = q.getContext("2d");
      if (qctx) {
        qctx.fillStyle = "#FFFFFF";
        qctx.fillRect(0, 0, q.width, q.height);
        qctx.fillStyle = "#000000";
        for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) if (cells[r][c]) qctx.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
        void canvasFile(q, `drops-${slug(drop.title)}-qr.png`).then((f) => alive && setQrFile(f), () => {});
      }
    }
    return () => {
      alive = false;
    };
  }, [look, drop, link]);

  const share = (file: File | null) => {
    if (!file) return;
    if (canShareFile(file)) {
      void navigator.share({ files: [file], title: drop.title, text: `${drop.title}: join in on Drops ${link}` }).catch((error: unknown) => {
        if ((error as { name?: string })?.name !== "AbortError") toastError(error);
      });
      return;
    }
    saveFile(file);
    toast("Saved to your device.");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast("Link copied.");
    } catch {
      toast("Couldn't copy. Long-press the link instead.");
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="invite-kit">
      <canvas ref={preview} width={270} height={480} aria-label="Invite poster preview" role="img" data-testid="invite-poster"
        className="mx-auto aspect-[9/16] w-full max-w-[220px] rounded-card bg-sunken shadow-art" />
      <Button block data-testid="invite-share-poster" loading={!poster} icon={<Share2 size={20} strokeWidth={1.75} aria-hidden />} onClick={() => share(poster)}>
        Share the poster
      </Button>
      <div className="flex items-center gap-2 rounded-field bg-sunken p-2 pl-4">
        <span data-testid="invite-link" className="min-w-0 flex-1 truncate font-mono text-label">{link.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant="secondary" data-testid="invite-copy" icon={<Copy size={16} strokeWidth={1.75} aria-hidden />} onClick={() => void copy()}>Copy</Button>
      </div>
      <Button block variant="secondary" size="sm" data-testid="invite-qr" loading={!qrFile} icon={<Download size={16} strokeWidth={1.75} aria-hidden />} onClick={() => qrFile && (saveFile(qrFile), toast("QR saved."))}>
        Save the QR (PNG)
      </Button>
      <p className="text-center text-caption text-ink-2">Everyone who opens the link can vote with one tap, no sign-up.</p>
    </div>
  );
}
