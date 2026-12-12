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
/** `primary`: the Run panel's one next step ("Share the Drop"), full width, in Volt. */
export function InviteButton({ drop, primary = false, label = "Invite your fans" }: { drop: DropWithOwner; primary?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={primary ? undefined : "sm"} variant={primary ? undefined : "secondary"} block={primary} data-testid="invite-open"
        icon={<Megaphone size={primary ? 18 : 16} strokeWidth={1.75} aria-hidden />} onClick={() => setOpen(true)}>
        {label}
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
