import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";

/** A missing Drop (HTTP 404): the friendly copy and a way home, not a dead end. */
export default function NotFound() {
  return (
    <div className="px-gutter py-6">
      <EmptyState title="This Drop isn't here" body="It may have been removed, or the link is incomplete."
        action={<LinkButton href="/" variant="secondary" size="sm">See live Drops</LinkButton>} />
    </div>
  );
}
