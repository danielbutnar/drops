"use client";

/**
 * The one Share sheet (Drop, entry, made-real, profile, clip). What it does, and nothing more:
 *  - the phone's own share sheet WITH the file (the clip MP4 or the 9:16 story card) where the
 *    browser can share files: that is how it reaches Instagram Stories, TikTok and WhatsApp;
 *  - plain web links for WhatsApp, Telegram, X and Facebook, and Copy link;
 *  - save the story card or the clip, then post it from the Instagram or TikTok app (they have
 *    no web share link, and nothing here ever says "posted").
 * Every link carries utm_source=share&utm_medium=<channel>; Drop and entry shares are logged
 * in `shares` with the ref code in the link.
 */
import { Copy, Download, Send, Share2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { canShareFile, shareOrigin } from "@/clip/share";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useSession } from "@/lib/auth/session";
import { getSupabase } from "@/lib/supabase/browser";
import type { ShareChannel, ShareKind } from "@/lib/types";
import { FacebookIcon, WhatsAppIcon, XIcon } from "@/share/brand-icons";
import { channelHref, newRefCode, withUtm, type LinkChannel } from "@/share/links";

export type ShareSheetProps = {
  /** Heading, e.g. "Share this Drop". */
  title: string;
  /** Path of the page being shared, e.g. /d/<id>. */
  path: string;
  /** The sentence that travels with the link. */
  text: string;
  /** What the OS share sheet shows as the title. */
  shareTitle: string;
  /** Logged in `shares`; null for a profile (no row fits it). */
  kind: ShareKind | null;
  dropId?: string | null;
  entryId?: string | null;
  /** The 9:16 story card route, e.g. /d/<id>/story-image. */
  storyPath?: string;
  /** A finished clip (MP4/WebM). It goes first to the native share sheet. */
  file?: File | null;
  onClose: () => void;
};

const CHANNELS: { id: LinkChannel; label: string; icon: ReactNode }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: <WhatsAppIcon size={22} /> },
  { id: "telegram", label: "Telegram", icon: <Send size={22} strokeWidth={1.75} aria-hidden /> },
  { id: "x", label: "X", icon: <XIcon size={20} /> },
  { id: "facebook", label: "Facebook", icon: <FacebookIcon size={22} /> },
];

const ALL_CHANNELS: ShareChannel[] = ["web_share", "link", "png", "download", "whatsapp", "x", "facebook", "telegram", "story_image"];

function saveBlob(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The Share sheet: the body below in a bottom sheet (a centred modal on desktop). */
export function ShareSheet({ title, onClose, ...body }: ShareSheetProps) {
  return (
    <Sheet title={title} caption="Share the link, or save the card and post it yourself" onClose={onClose} testId="share-sheet">
      <ShareBody {...body} />
    </Sheet>
  );
}

/** The share options themselves, so a studio can show them inline instead of stacking a sheet. */
export function ShareBody(props: Omit<ShareSheetProps, "title" | "onClose">) {
  const { path, text, shareTitle, kind, dropId = null, entryId = null, storyPath, file = null } = props;
  const { toast } = useToast();
  const { userId } = useSession();
  const [story, setStory] = useState<File | null>(null);
  const [storyFailed, setStoryFailed] = useState(false);
  const [origin] = useState(shareOrigin);
  // One ref code per channel for this open sheet, so a tap is attributed to the tap's channel.
  const [codes] = useState<Record<ShareChannel, string>>(() => Object.fromEntries(ALL_CHANNELS.map((c) => [c, newRefCode()])) as Record<ShareChannel, string>);
  const codeFor = (channel: ShareChannel) => codes[channel];

  const linkFor = (channel: ShareChannel): string => {
    const url = new URL(`${origin}${path}`);
    if (kind) url.searchParams.set("ref", codeFor(channel));
    return withUtm(url.toString(), channel);
  };

  const log = (channel: ShareChannel) => {
    if (!kind || (!dropId && !entryId)) return;
    void Promise.resolve(getSupabase().from("shares").insert({
      kind, channel, drop_id: dropId, entry_id: entryId, user_id: userId, ref_code: codeFor(channel),
    })).catch(() => {});
  };

  // The story card is fetched ahead, so the tap that shares it still holds the user gesture.
  useEffect(() => {
    if (!storyPath) return;
    let alive = true;
    void fetch(storyPath).then(async (res) => {
      if (!res.ok) throw new Error("story");
      const blob = await res.blob();
      if (alive) setStory(new File([blob], `drops-story-${path.split("/").filter(Boolean).join("-").slice(0, 60)}.png`, { type: "image/png" }));
    }).catch(() => alive && setStoryFailed(true));
    return () => {
      alive = false;
    };
  }, [storyPath, path]);

  const primary = file ?? story;
  const nativeFile = useMemo(() => (primary && typeof navigator !== "undefined" ? canShareFile(primary) : false), [primary]);
  const nativeLink = typeof navigator !== "undefined" && typeof navigator.share === "function" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const shareNative = () => {
    const link = linkFor("web_share");
    log("web_share");
    const data: ShareData = nativeFile && primary ? { files: [primary], title: shareTitle, text: `${text} ${link}` } : { title: shareTitle, text, url: link };
    void navigator.share(data).catch((e) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast("Couldn't open the share sheet. Use the buttons below.");
    });
  };

  const copy = async () => {
    log("link");
    try {
      await navigator.clipboard.writeText(linkFor("link"));
      toast("Link copied.");
    } catch {
      toast("Couldn't copy. Copy the address bar instead.");
    }
  };

  const saveStory = () => {
    if (!story) return;
    log("story_image");
    saveBlob(story);
    toast("Story card saved. Post it from Instagram or TikTok.");
  };
  const saveClip = () => {
    if (!file) return;
    log("download");
    saveBlob(file);
    toast("Clip saved. Post it from Instagram or TikTok.");
  };

  return (
      <div className="flex flex-col gap-4" data-testid="share-body">
        {storyPath ? (
          <div className="flex items-center gap-4 rounded-card bg-sunken p-3" data-testid="share-story">
            <div className="aspect-[9/16] w-[72px] shrink-0 overflow-hidden rounded-field bg-raised shadow-1">
              {storyFailed ? null : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={storyPath} alt="The story card for this share" width={72} height={128} className="h-full w-full object-cover" />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div>
                <p className="text-label">Story card</p>
                <p className="text-caption text-ink-2">9:16 with a QR back here. For Stories and TikTok.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={!story} data-testid="share-save-story" icon={<Download size={16} strokeWidth={1.75} aria-hidden />} onClick={saveStory}>Save card</Button>
                {file ? <Button size="sm" variant="secondary" data-testid="share-save-clip" icon={<Download size={16} strokeWidth={1.75} aria-hidden />} onClick={saveClip}>Save clip</Button> : null}
              </div>
            </div>
          </div>
        ) : file ? (
          <Button variant="secondary" size="sm" data-testid="share-save-clip" icon={<Download size={16} strokeWidth={1.75} aria-hidden />} onClick={saveClip}>Save clip</Button>
        ) : null}

        {nativeFile || nativeLink ? (
          <Button block data-testid="share-native" icon={<Share2 size={20} strokeWidth={1.75} aria-hidden />} onClick={shareNative}>
            {nativeFile ? (file ? "Share the clip" : "Share the card") : "Share"}
          </Button>
        ) : null}

        <div className="grid grid-cols-5 gap-2" role="group" aria-label="Share with">
          {CHANNELS.map((c) => (
            <a key={c.id} href={channelHref(c.id, linkFor(c.id), text)} target="_blank" rel="noopener noreferrer" data-testid={`share-${c.id}`}
              onClick={() => log(c.id)}
              className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-field bg-sunken px-1 text-ink active:bg-raised lg:hover:bg-raised">
              {c.icon}
              <span className="text-[12px] font-medium leading-none">{c.label}</span>
            </a>
          ))}
          <button type="button" onClick={() => void copy()} data-testid="share-copy"
            className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-field bg-sunken px-1 text-ink active:bg-raised lg:hover:bg-raised">
            <Copy size={20} strokeWidth={1.75} aria-hidden />
            <span className="text-[12px] font-medium leading-none">Copy link</span>
          </button>
        </div>

        <p data-testid="share-ig-tiktok-note" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">
          <span className="text-label text-ink">Instagram and TikTok</span> have no share link for websites. Save the {file ? "clip" : "card"}, then post it from their app. Drops never posts for you.
        </p>
      </div>
  );
}
