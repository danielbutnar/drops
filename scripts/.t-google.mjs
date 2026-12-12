// Creates a Google-provider user (as Supabase would after OAuth) and prints a magic-link token for it.
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
const env = fs.readFileSync(".env.local", "utf8");
const g = (k) => (new RegExp(`^${k}=(.*)$`, "m").exec(env)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
const admin = createClient(g("NEXT_PUBLIC_SUPABASE_URL"), g("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const email = process.argv[2];
const { data: u, error: e1 } = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { provider: "google", providers: ["google"] }, user_metadata: { full_name: "Ana Test Seven" } });
if (e1) { console.error("create", e1.message); process.exit(1); }
await admin.auth.admin.updateUserById(u.user.id, { app_metadata: { provider: "google", providers: ["google"] } });
const { data: check } = await admin.auth.admin.getUserById(u.user.id);
const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
if (error) { console.error("link", error.message); process.exit(1); }
console.log(JSON.stringify({ id: u.user.id, provider: check.user.app_metadata.provider, token: data.properties.hashed_token }));
