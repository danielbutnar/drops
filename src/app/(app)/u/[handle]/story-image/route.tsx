import { profileStory } from "@/share/story";

/** The 9:16 story card (1080x1920) for sharing to Stories, TikTok and WhatsApp Status. */
export async function GET(request: Request, context: RouteContext<"/u/[handle]/story-image">) {
  const { handle } = await context.params;
  return profileStory(request, decodeURIComponent(handle));
}
