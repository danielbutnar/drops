import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";

/** The not-found state /live and /stage share (a stale QR, a deleted Drop), with a way on. */
export function DropMissing() {
  return (
    <div className="px-gutter py-6">
      <EmptyState title="This Drop isn't here" body="Scan the code again, or ask for the link."
        action={<LinkButton href="/" variant="secondary" size="sm">See live Drops</LinkButton>} />
    </div>
  );
}
