import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";

/** A missing profile (HTTP 404): the friendly copy and a way home, not a dead end. */
export default function NotFound() {
  return (
    <div className="px-gutter py-6">
      <EmptyState title="Nobody has this handle" body="Check the spelling, or search in Discover."
        action={<LinkButton href="/" variant="secondary" size="sm">See live Drops</LinkButton>} />
    </div>
  );
}
