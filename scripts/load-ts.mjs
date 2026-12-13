// Lets plain node scripts import the app's pure TypeScript modules (src/**/*.ts) as they are:
// Node 24 transforms the types away (parameter properties included), and this hook resolves the
// "@/" alias and extensionless relative imports the way the bundler does. Only for modules
// without JSX or "server-only".
//
//   import { loadTs } from "./load-ts.mjs";
//   const { styleOf } = await loadTs("src/ai/titles/style.ts");
import fs from "node:fs";
import path from "node:path";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function existing(base) {
  for (const candidate of [base, `${base}.ts`, path.join(base, "index.ts")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, next) {
    let base = null;
    if (specifier.startsWith("@/")) base = path.join(root, "src", specifier.slice(2));
    else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.endsWith(".ts")) {
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    if (base) {
      const file = existing(base);
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !url.endsWith(".ts")) return next(url, context);
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    return { format: "module", source: stripTypeScriptTypes(source, { mode: "transform", sourceUrl: url }), shortCircuit: true };
  },
});

export const loadTs = (relative) => import(pathToFileURL(path.join(root, relative)).href);
