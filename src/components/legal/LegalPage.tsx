import Link from "next/link";
import type { ReactNode } from "react";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[680px] px-5 pb-28 pt-8 text-ink">
      <Link href="/" className="text-caption text-ink-2 underline underline-offset-4">Back to Drops</Link>
      <h1 className="mt-6 font-serif text-[44px] uppercase leading-[0.95]">{title}</h1>
      <p className="mt-2 text-caption text-ink-2">Last updated {updated}</p>
      <div className="mt-8 space-y-6 text-body leading-relaxed [&_h2]:mt-10 [&_h2]:font-serif [&_h2]:text-[24px] [&_h2]:uppercase [&_li]:ml-5 [&_li]:list-disc [&_a]:underline [&_a]:underline-offset-4">
        {children}
      </div>
    </main>
  );
}
