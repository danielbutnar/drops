import { entryStory } from "@/share/story";

/** The 9:16 story card (1080x1920) for sharing to Stories, TikTok and WhatsApp Status. */
export async function GET(request: Request, context: RouteContext<"/e/[id]/story-image">) {
  const { id } = await context.params;
  return entryStory(request, decodeURIComponent(id));
}
