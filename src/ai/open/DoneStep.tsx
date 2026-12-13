"use client";

/**
 * After Publish: the Drop is live. Share link, QR (for a poster, a screen or the room), "Run it
 * live on a stage" and "View your Drop" (COMPREHENSION #2, PRODUCT_MODEL §5: "share link and QR").
 */
import { Copy, ExternalLink, MonitorPlay, Share2 } from "lucide-react";
import Link from "next/link";
import qrcode from "qrcode-generator";
import { openShare } from "@/share/open";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/Button";
import { ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { AskBlock } from "@/drops/components/Clarity";
import { useDrop } from "@/lib/api/drops";
import { useNow } from "@/lib/useNow";

function Qr({ value, size = 184 }: { value: string; size?: number }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) if (qr.isDark(r, c)) d += `M${c + 3} ${r + 3}h1v1h-1z`;
    return { path: d, n: count + 6 };
  }, [value]);
  return (
    <svg data-testid="open-done-qr" role="img" aria-label="QR code for your Drop" viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" className="rounded-well bg-cream">
      <path d={path} fill="#0B0B0F" />
    </svg>
  );
}

const noSubscribe = () => () => {};
const handheld = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

export function DoneStep({ dropId }: { dropId: string }) {
  const query = useDrop(dropId);
  const now = useNow(30_000);
  const { toast } = useToast();
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);

  if (query.isPending) return <ScreenSkeleton />;
  const drop = query.data;
  if (query.isError || !drop) return <div className="px-gutter py-6"><ErrorState message="Your Drop was published, but it didn&rsquo;t load here. Find it on your profile under Drops." onRetry={() => void query.refetch()} /></div>;

  const url = `${origin}/d/${drop.id}`;
  const copy = () => void navigator.clipboard?.writeText(url).then(() => toast("Link copied."), () => toast("Copy the link from the box."));
  const share = () => {
    if (openShare({ title: "Share your Drop", path: `/d/${drop.id}`, text: `${drop.title} · on Drops`, shareTitle: drop.title, kind: "drop_link", dropId: drop.id, storyPath: `/d/${drop.id}/story-image` })) return;
    if (handheld() && navigator.share) void navigator.share({ title: drop.title, text: `${drop.title} · on Drops`, url }).catch(() => {});
    else copy();
  };

  return (
    <div data-testid="open-done" className="flex flex-col gap-5 px-gutter pb-10 pt-4 lg:mx-auto lg:max-w-[720px] lg:px-6 lg:pt-8">
      <header>
        <p className="text-micro uppercase text-valid">Published</p>
        <h1 tabIndex={-1} className="mt-1 font-display text-[2.5rem] font-black uppercase leading-[0.95]">Your Drop is live</h1>
        <p className="mt-2 text-body text-ink-2">Now get people in: share the link, put the QR on a screen or a poster, or run it live on a stage.</p>
      </header>

      <div data-type={drop.type} className="rounded-card bg-surface p-4 shadow-1">
        <AskBlock drop={drop} now={now} link={false} heading="h2" />
      </div>

      <section aria-label="Share" className="grid gap-4 rounded-card bg-surface p-4 shadow-1 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className="flex justify-center">{origin ? <Qr value={url} /> : <span className="h-[184px] w-[184px] rounded-well bg-sunken" />}</div>
        <div className="flex min-w-0 flex-col gap-3">
          <span className="text-caption text-ink-2">Your Drop&rsquo;s link</span>
          <input readOnly value={url} data-testid="open-done-link" aria-label="Your Drop's link" onFocus={(e) => e.currentTarget.select()}
            className="h-12 w-full rounded-field bg-sunken px-4 font-mono text-mono text-ink shadow-[inset_0_0_0_1px_var(--line)]" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} data-testid="open-done-copy" className={buttonClass({ variant: "secondary", size: "sm" })}><Copy size={16} aria-hidden /> Copy link</button>
            <button type="button" onClick={share} data-testid="open-done-share" className={buttonClass({ variant: "secondary", size: "sm" })}><Share2 size={16} aria-hidden /> Share</button>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href={`/d/${drop.id}`} data-testid="open-done-view" className={buttonClass({ block: true })}>View your Drop</Link>
        <a href={`/stage/${drop.id}`} target="_blank" rel="noopener" data-testid="open-done-stage" className={buttonClass({ variant: "secondary", block: true })}>
          <MonitorPlay size={20} aria-hidden /> Run it live on a stage <ExternalLink size={16} aria-hidden />
        </a>
      </div>
      <p className="text-caption text-ink-2">The stage opens in a new window for a projector or a big screen: the room scans the QR and votes live.</p>
      <Link href="/open" className="self-start text-chip text-ink-2 underline underline-offset-4 hover:text-ink">Open another Drop</Link>
    </div>
  );
}
