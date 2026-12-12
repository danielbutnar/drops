import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";
import { readRoomState } from "@/lib/server/roomVotes";
import type { DropState } from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The same public state GET /api/drops/[id]/state serves (publishable key, no session, plus the
 * room vote added with the service key), read
 * on the server so /live can paint the Drop in its first HTML. Null on any failure: the page
 * then loads it on the client as before.
 */
export async function readDropState(dropId: string): Promise<DropState | null> {
  if (!UUID_RE.test(dropId) || !isSupabaseConfigured) return null;
  try {
    const room = await readRoomState(dropId);
    if (room !== undefined) return room;
    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.rpc("get_drop_state", { p_drop_id: dropId });
    return error || !data ? null : (data as unknown as DropState);
  } catch {
    return null;
  }
}
