import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
const env = fs.readFileSync(".env.local", "utf8");
const g = (k) => (new RegExp(`^${k}=(.*)$`, "m").exec(env)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
const admin = createClient(g("NEXT_PUBLIC_SUPABASE_URL"), g("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const { data } = await admin.auth.admin.getUserById(process.argv[2]);
const { data: p } = await admin.from("profiles").select("handle, display_name").eq("id", process.argv[2]).maybeSingle();
console.log(JSON.stringify({ app: data.user.app_metadata, profile: p }));
