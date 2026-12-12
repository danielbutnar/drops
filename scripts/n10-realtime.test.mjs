// N-10 end-to-end: a notification inserted by a statement-level trigger still reaches the user's
// private realtime channel. Makes one guest through the app (POST <base>/api/auth/guest), signs in,
// subscribes to user:<id> (event "notification"), inserts ONE notification for that guest with the
// service connection, and waits for the broadcast. Cleans up the notification afterwards.
//   node scripts/n10-realtime.test.mjs [base=http://localhost:3011]   (staging .env.local)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(fs.readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const base = process.argv[2] ?? "http://localhost:3011";

const guest = await (await fetch(`${base}/api/auth/guest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
if (!guest.user_id) throw new Error(`guest failed: ${JSON.stringify(guest).slice(0, 120)}`);
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { error: signInError } = await supabase.auth.signInWithPassword({ email: guest.email, password: guest.password });
if (signInError) throw signInError;
await supabase.realtime.setAuth();

const received = new Promise((resolve) => {
  supabase.channel(`user:${guest.user_id}`, { config: { private: true } })
    .on("broadcast", { event: "notification" }, (m) => resolve(m.payload))
    .subscribe((status) => { if (status !== "SUBSCRIBED") return; subscribed(); });
});
let subscribed;
await new Promise((r) => { subscribed = r; });

const sql = postgres(env.DATABASE_URL, { max: 1, prepare: false });
const t0 = performance.now();
const [row] = await sql`insert into public.notifications (user_id, kind, data) values (${guest.user_id}, 'mention', ${sql.json({ test: "n10" })}) returning id`;
const payload = await Promise.race([received, new Promise((r) => setTimeout(() => r(null), 15000))]);
const ms = Math.round(performance.now() - t0);
await sql`delete from public.notifications where id = ${row.id}`;
await sql.end();
await supabase.removeAllChannels();
const ok = payload && payload.id === row.id;
console.log(ok ? `PASS  broadcast reached user:${guest.user_id.slice(0, 8)}… in ${ms} ms (payload id matches, kind ${payload.kind})` : `FAIL  no broadcast within 15 s (got ${JSON.stringify(payload)})`);
process.exit(ok ? 0 : 1);
