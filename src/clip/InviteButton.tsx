"use client";

import { Megaphone } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { StageLinks } from "@/drops/components/StageLinks";
import type { DropWithOwner } from "@/lib/types";

// The poster renderer loads only when the kit is opened.
const InviteKit = dynamic(() => import("@/clip/InviteKit"), {
  ssr: false,
  loading: () => <div className="mx-auto aspect-[9/16] w-full max-w-[220px] animate-skeleton rounded-card bg-sunken" />,
});

/** The owner's "Invite your fans" button on the Drop page: link, QR and story poster. */
export function InviteButton({ drop }: { drop: DropWithOwner }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" data-testid="invite-open" icon={<Megaphone size={16} strokeWidth={1.75} aria-hidden />} onClick={() => setOpen(true)}>
        Invite your fans
      </Button>
      {open ? (
        <Sheet title="Invite your fans" caption="A link, a QR and a story poster for this Drop" onClose={() => setOpen(false)} testId="invite-sheet" tall>
          <InviteKit drop={drop} />
          {/* Present it in the room too (DESKTOP_AUDIT row 9). */}
          <div className="mt-5"><StageLinks dropId={drop.id} /></div>
        </Sheet>
      ) : null}
    </>
  );
}
