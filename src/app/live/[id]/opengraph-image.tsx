import { OG_SIZE } from "@/components/social/og";
import DropImage from "@/app/(app)/d/[id]/opengraph-image";

export const alt = "Vote live on Drops";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The same share card as the Drop page: /live links (the room's QR) preview with the Drop's art. */
export default DropImage;
