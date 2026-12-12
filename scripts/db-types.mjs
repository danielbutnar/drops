// Regenerates src/lib/database.types.ts from the live database (coordinator only, after
// `pnpm db:migrate`). Uses the Supabase CLI against the project named by SUPABASE_PROJECT_REF
// (or derived from NEXT_PUBLIC_SUPABASE_URL); needs SUPABASE_ACCESS_TOKEN. No Docker required.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
const envFile = path.join(root, ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const ref =
  env.SUPABASE_PROJECT_REF ||
  (/^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env.NEXT_PUBLIC_SUPABASE_URL ?? "") ?? [])[1];
if (!ref || !env.SUPABASE_ACCESS_TOKEN) {
  console.error("db:types needs SUPABASE_ACCESS_TOKEN and NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_PROJECT_REF).");
  process.exit(1);
}
// The CLI installed in this repo (devDependency), called directly: no pnpm on PATH needed.
const win = process.platform === "win32";
const bin = path.join(root, "node_modules", ".bin", win ? "supabase.cmd" : "supabase");
if (!/^[a-z0-9]{16,32}$/.test(ref)) {
  console.error("SUPABASE_PROJECT_REF does not look like a project ref.");
  process.exit(1);
}
const out = execFileSync(
  win ? `"${bin}"` : bin,
  ["gen", "types", "typescript", "--project-id", ref, "--schema", "public"],
  { cwd: root, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, shell: win, stdio: ["ignore", "pipe", "inherit"] },
);
if (!out.includes("export type Database")) {
  console.error("Unexpected output from supabase gen types; file left unchanged.");
  process.exit(1);
}
fs.writeFileSync(path.join(root, "src", "lib", "database.types.ts"), out);
console.log("wrote src/lib/database.types.ts");
