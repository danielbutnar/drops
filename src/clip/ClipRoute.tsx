"use client";

import { ArrowLeft } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use } from "react";

const ClipStudio = dynamic(() => import("@/clip/ClipStudio").then((m) => m.ClipStudio), {
  ssr: false,
  loading: () => <div className="mx-auto aspect-[9/16] w-full max-w-[300px] animate-skeleton rounded-card bg-sunken" />,
});

/** /clip/[id]: the clip studio on its own page (deep link from the entry page and the inbox). */
export function ClipRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="flex flex-col gap-4 px-gutter pb-8 pt-4">
      <header className="flex items-center gap-2">
        <Link href={`/e/${id}`} aria-label="Back to the entry" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-pill text-ink">
          <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
        </Link>
        <h1 className="font-serif text-title">Clip</h1>
      </header>
      <ClipStudio entryId={id} />
    </div>
  );
}
