import { LinkButton } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col items-center justify-center gap-3 px-gutter text-center">
      <h1 className="font-serif text-display">Nothing here</h1>
      <p className="text-body text-ink-2">That link doesn&rsquo;t lead to a Drop, an entry or a profile.</p>
      <LinkButton href="/" className="mt-2">Go to the live Drops</LinkButton>
    </div>
  );
}
