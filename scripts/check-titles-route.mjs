// POST /api/ai/titles end to end against a running app on STAGING: the auth gate, the input and
// Drop checks, then real title ideas for the seeded song_title Drops (the real model when the
// server runs with AI on, or the labelled rules with --ai-off). Makes one guest through the app,
// signs in with the app's own cookie format, and deletes the guest at the end. Writes nothing
// else: it proves no entry is created.
//
//   node scripts/check-titles-route.mjs [base=http://localhost:3011] [--ai-off]
//
// With AI on it makes 3 Sonnet calls (about 3 cents, through the spend guard).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { loadTs } from "./load-ts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(fs.readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith("http")) ?? "http://localhost:3011";
const aiOff = args.includes("--ai-off");
if (!env.NEXT_PUBLIC_SUPABASE_URL.includes("kzydcpxpxbdiuxvbsilg")) throw new Error("staging only");

const { tooCloseTo } = await loadTs("src/ai/titles/score.ts");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "supabase/seed/artist_catalogue.json"), "utf8"));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

let passed = 0;
const check = (cond, label) => {
  assert.ok(cond, label);
  passed += 1;
  console.log(`ok  ${label}`);
};
// The route allows a burst of 3, then one call every 5 s per person: pace the calls the same way.
let sent = 0;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const post = async (body, cookie) => (cookie && (sent += 1) > 3 ? pause(5200) : Promise.resolve()).then(() => fetch(`${base}/api/ai/titles`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
  body: typeof body === "string" ? body : JSON.stringify(body),
}));

// The seeded Drops (owner handle → Drop id), and one live Drop of another type.
const { data: drops } = await admin.from("drops").select("id, type, status, owner:profiles!drops_owner_id_fkey(handle)").in("status", ["live", "made_real"]);
const songDrop = (handle) => drops.find((d) => d.type === "song_title" && d.owner?.handle === handle)?.id;
const otherDrop = drops.find((d) => d.type !== "song_title")?.id;
const DROPS = { inna: songDrop("inna"), irinarimes: songDrop("irinarimes"), holymolly: songDrop("holymolly") };
assert.ok(DROPS.inna && DROPS.irinarimes && DROPS.holymolly && otherDrop, "seeded Drops found");

check((await post({ drop_id: DROPS.inna })).status === 401, "401 without a session (no unauthenticated AI)");

// One guest, signed in the way the app's browser client does it (cookies written by @supabase/ssr).
const guest = await (await fetch(`${base}/api/auth/guest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
assert.ok(guest.user_id, `guest: ${JSON.stringify(guest).slice(0, 80)}`);
const jar = new Map();
const ssr = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    setAll: (list) => {
      for (const { name, value } of list) {
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
    },
  },
});
const { error: signInError } = await ssr.auth.signInWithPassword({ email: guest.email, password: guest.password });
if (signInError) throw signInError;
const cookie = [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; ");

const entriesBefore = (await admin.from("entries").select("id", { count: "exact", head: true }).in("drop_id", Object.values(DROPS))).count;

try {
  check((await post("{nope", cookie)).status === 400, "400 for a body that isn't JSON");
  check((await post({ drop_id: DROPS.inna, mode: "copy" }, cookie)).status === 400, "400 for an unknown mode");
  check((await post({ drop_id: "00000000-0000-4000-8000-000000000000" }, cookie)).status === 404, "404 for a Drop that doesn't exist");
  check((await post({ drop_id: otherDrop }, cookie)).status === 400, "400 for a Drop that isn't Name the song");

  const runs = [
    { handle: "inna", mode: "style", draft: "" },
    { handle: "irinarimes", mode: "style", draft: "Metroul de la 3" },
    { handle: "holymolly", mode: "general", draft: "" },
  ];
  for (const run of runs) {
    const t0 = performance.now();
    const response = await post({ drop_id: DROPS[run.handle], mode: run.mode, draft: run.draft }, cookie);
    const ms = Math.round(performance.now() - t0);
    const body = await response.json();
    check(response.status === 200, `${run.handle} ${run.mode}: 200 in ${ms} ms`);
    check(body.ideas.length === 5, `${run.handle} ${run.mode}: 5 ideas`);
    const released = catalogue.artists.find((a) => a.handle === run.handle).titles.map((t) => t.title);
    for (const idea of body.ideas) {
      assert.ok(typeof idea.title === "string" && idea.title && typeof idea.why === "string" && idea.why, JSON.stringify(idea));
      assert.ok(Array.isArray(idea.checks) && typeof idea.score === "number" && typeof idea.passes === "boolean", JSON.stringify(idea));
      assert.equal(tooCloseTo(idea.title, released), null, `${idea.title} is a released ${run.handle} title`);
      assert.equal(idea.rule, null, `${idea.title} breaks ${idea.rule}`);
      assert.notEqual(idea.title.toLowerCase(), run.draft.toLowerCase());
    }
    check(true, `${run.handle} ${run.mode}: every idea has a why, checks and a score, none is a released title or breaks a rule`);
    if (aiOff) {
      check(body.source === "rules" && body.model === null && /^AI is off/.test(body.notice) && body.ideas.every((i) => i.source === "rules" && i.why.startsWith("Rules: ")),
        `${run.handle} ${run.mode}: AI off → labelled rules ideas`);
    } else {
      check(["ai", "mixed"].includes(body.source) && body.model === "claude-sonnet-5-5" && body.ideas.some((i) => i.source === "ai"),
        `${run.handle} ${run.mode}: real model output (${body.source}, ${body.model})`);
    }
    if (run.mode === "style") {
      check(body.mode === "style" && /oldid=\d+/.test(body.catalogue?.source_url ?? "") && body.catalogue.count === released.length,
        `${run.handle}: style learned from ${body.catalogue?.count} released titles (${body.catalogue?.source_name})`);
    } else {
      check(body.mode === "general", `${run.handle}: general mode`);
    }
    console.log(`    notice: ${body.notice ?? "-"}`);
    for (const idea of body.ideas) console.log(`    ${idea.source === "ai" ? "AI   " : "RULES"} ${idea.title}  [${idea.score}${idea.passes ? ", passes" : ""}]  ${idea.why}${idea.cites?.length ? `  (cites ${idea.cites.join(", ")})` : ""}`);
    if (run.mode === "style" && !aiOff) check(body.ideas.filter((i) => i.cites.length > 0).length >= 3, `${run.handle}: most whys name the artist's real released titles`);
  }

  const entriesAfter = (await admin.from("entries").select("id", { count: "exact", head: true }).in("drop_id", Object.values(DROPS))).count;
  check(entriesAfter === entriesBefore, "nothing was posted: ideas only enter a draft when the fan taps Try");
} finally {
  await admin.auth.admin.deleteUser(guest.user_id);
  console.log(`(guest ${guest.handle} deleted)`);
}
console.log(`\n${passed} checks passed${aiOff ? " (AI off)" : ""}`);
