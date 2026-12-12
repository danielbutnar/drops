// The ?next= return path after sign-in (src/lib/auth/next.ts): same-origin paths only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNext } from "../../src/lib/auth/next.ts";

const BASE = "https://drops.example";

test("paths that would leave the site fall back to /", () => {
  const escapes = [
    "https://elsewhere.example/", "//elsewhere.example", "/\\elsewhere.example", "/\t/elsewhere.example",
    "/\n/elsewhere.example", "/\r/elsewhere.example", "/\t\\elsewhere.example", "\t//elsewhere.example",
    "/\u0000/x", "/a\\b", "javascript:alert(1)", "elsewhere.example", "", null, undefined,
  ];
  for (const next of escapes) {
    assert.equal(safeNext(next), "/", JSON.stringify(next));
  }
});

test("every input safeNext accepts stays on this origin", () => {
  const tries = ["/x", "/\t/a", "/\\/a", "/%2F%2Fa", "/./a", "/../a", "/%09/a", "/?next=//a", "/#//a", "/a/../../b", "/ /a", "/　/a"];
  for (const next of tries) {
    const safe = safeNext(next);
    assert.equal(new URL(safe, BASE).origin, BASE, JSON.stringify(next));
  }
});

test("ordinary in-app paths are kept as they are", () => {
  for (const next of ["/", "/d/abc?tab=entries", "/live/11111111-1111-4111-8111-111111111111", "/u/coral_fox#top", "/%E2%9C%93"]) {
    assert.equal(safeNext(next), next);
  }
  assert.equal(safeNext("//x", "/home"), "/home", "custom fallback");
});
