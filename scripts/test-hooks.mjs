// Lets `node --test` run the app's pure TypeScript modules: maps the "@/..." alias to src/ and
// resolves extensionless relative imports to .ts (Node strips the types itself).
//   node --import ./scripts/test-hooks.mjs --test src/**/*.test.ts
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = specifier;
    if (target.startsWith("@/")) target = pathToFileURL(path.join(root, "src", target.slice(2))).href;
    const local = target.startsWith("file:") || target.startsWith("./") || target.startsWith("../");
    if (local && !/\.[cm]?[jt]sx?$/.test(target)) {
      const base = target.startsWith("file:") ? fileURLToPath(target) : path.resolve(path.dirname(fileURLToPath(context.parentURL)), target);
      for (const ext of [".ts", "/index.ts"]) if (existsSync(base + ext)) return nextResolve(pathToFileURL(base + ext).href, context);
    }
    return nextResolve(target, context);
  },
});
