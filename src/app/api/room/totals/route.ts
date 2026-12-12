import { roomAdmin } from "@/lib/server/roomVotes";

/**
 * Device votes per Drop and per entry (room_totals), for lists that show account counters:
 * the client adds them so every surface shows one number (PRODUCT_MODEL §4.5). The same bytes
 * for everyone: the CDN keeps them for 3 s, so the database sees at most one read per 3 s.
 */
export async function GET() {
  const empty = { drops: {}, entries: {} };
  const admin = roomAdmin();
  if (!admin) return Response.json(empty, { headers: { "Cache-Control": "no-store" } });
  const { data, error } = await admin.rpc("room_totals");
  if (error || !data) return Response.json(empty, { status: 200, headers: { "Cache-Control": "no-store" } });
  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=3, stale-while-revalidate=10",
      "CDN-Cache-Control": "public, s-maxage=3, stale-while-revalidate=10",
    },
  });
}
