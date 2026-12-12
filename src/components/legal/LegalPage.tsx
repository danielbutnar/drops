import Link from "next/link";
import type { ReactNode } from "react";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-[680px] px-gutter pb-10 pt-4 text-ink" data-testid="legal-page">
      <Link href="/" className="-ml-1 inline-flex min-h-11 items-center px-1 text-caption text-ink-2 underline decoration-line-2 underline-offset-4">Back to Drops</Link>
      <h1 className="mt-4 font-display text-display [text-wrap:balance]">{title}</h1>
      <p className="mt-2 text-caption text-ink-2">Last updated {updated}</p>
      <div className="mt-8 space-y-4 text-body text-ink-2 [&_a]:font-semibold [&_a]:text-ink [&_a]:underline [&_a]:decoration-line-2 [&_a]:underline-offset-4 [&_h2]:!mt-10 [&_h2]:font-display [&_h2]:text-title [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_li+li]:mt-2 [&_strong]:text-ink">
        {children}
      </div>
    </article>
  );
}
