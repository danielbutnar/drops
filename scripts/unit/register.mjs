// Unit tests run the app's TypeScript modules in plain Node (type stripping). This loader maps
// the "@/..." alias to src/, resolves extensionless relative imports to .ts, adds the .js that
// "next/server" and other next entry points need, and stubs the
// "server-only" marker package, which only means something inside a Next.js build.
import { register } from "node:module";

register("./loader.mjs", import.meta.url);
