// usage: node q.mjs "<sql>"  (run with cwd = worktree so postgres resolves)
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/package.json");
const pg = require("postgres"); const postgres = pg.default ?? pg;
const env = fs.readFileSync("C:/Users/danie/hackathon-2026-12-13/ops/.env.drops-staging", "utf8");
const url = /^DATABASE_URL=(.*)$/m.exec(env)[1].trim().replace(/^["']|["']$/g, "");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const q = process.argv[2];
try { const r = await sql.unsafe(q); console.log(JSON.stringify(r, null, 1)); } catch (e) { console.error("ERR", e.message); }
await sql.end();
