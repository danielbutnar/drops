// The moderation pass, app side: the texts the server checks for an entry or comment
// (src/ai/precheck.ts), the moderate route (src/app/api/ai/moderate/route.ts) with its AI and
// auth modules mocked, and recordPass's request to a fake Supabase REST server. No network,
// no model, fictional data only.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, mock, test } from "node:test";

// A fake Supabase REST server for recordPass, up before any app module reads the environment.
const bodies = [];
let status = 204;
const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  bodies.push({ path: new URL(req.url, "http://fake").pathname, body: JSON.parse(raw || "null") });
  res.writeHead(status, { "content-type": "application/json" });
  res.end(status === 204 ? undefined : JSON.stringify({ code: "XX000", message: "boom", details: null, hint: null }));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
after(() => server.close());
process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.SUPABASE_SECRET_KEY = "unit-test-secret-not-real";

const precheck = await import("../../src/ai/precheck.ts");

describe("checkPieces", () => {
  test("an entry's caption and payload words, then its other strings, without colours or repeats", () => {
    const texts = precheck.subjectTexts({ payload: { option_id: "x-1", why: "Loud", colors: ["#fff"], line: "Loud" }, caption: "Hear me" });
    assert.deepEqual(precheck.checkPieces(texts), ["Hear me", "Loud", "x-1"]);
  });

  test("strings a view may show under colour or style keys are checked too, colours and ids are not", () => {
    const merch = precheck.subjectTexts({ payload: { garment: "tee", color: { name: "Midnight", hex: "#111111" }, print: { kind: "text", lines: ["HI THERE"], font: "Grotesk Black", colors: ["#FFFFFF"] }, placement: ["front_center"] } });
    assert.deepEqual(merch, ["", "tee", "HI THERE", "front_center", "Midnight · text · Grotesk Black"]);
    const design = precheck.subjectTexts({ payload: { name: "Night sign", colors: { background: "#0B0B2B", gradient: "sea to sunrise" }, shape: { kind: "ellipse_ring" }, ref_id: "11111111-1111-4111-8111-111111111111", phone: "0722 000 000" } });
    assert.deepEqual(design, ["", "Night sign", "sea to sunrise · ellipse_ring · 0722 000 000"]);
  });

  test("long texts are cut at spaces into pieces the moderator reads whole, and nothing is lost", () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`);
    const pieces = precheck.checkPieces([words.join(" ")]);
    assert.ok(pieces.length > 1);
    for (const piece of pieces) assert.ok(Array.from(piece).length <= precheck.CHECK_PIECE_CHARS, piece.length);
    assert.equal(pieces.join(" "), words.join(" "));
  });

  test("a text without spaces is cut hard, by characters, keeping every character", () => {
    const text = "ă".repeat(301) + "🎤".repeat(400);
    const pieces = precheck.checkPieces([text]);
    for (const piece of pieces) assert.ok(Array.from(piece).length <= precheck.CHECK_PIECE_CHARS);
    assert.equal(pieces.join(""), text);
  });

  test("more than 12 pieces is too much for one check", () => {
    assert.equal(precheck.checkPieces(Array.from({ length: 13 }, (_, i) => `distinct text ${i}`)), null);
    assert.ok(precheck.checkPieces(["x ".repeat(2_000)]).length <= 2, "repeated pieces count once");
  });
});

describe("precheck in the browser", () => {
  test("entries and comments always ask the server, with what the RPC will publish", async () => {
    const sent = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return Response.json({ verdict: "ok", category: null });
    };
    try {
      const subject = { payload: { colors: { background: "#000000" } }, caption: null };
      assert.equal((await precheck.precheck("entry", [], subject)).verdict, "ok");
      assert.deepEqual(sent.at(-1), { url: "/api/ai/moderate", body: { kind: "entry", texts: [], subject } });
      await precheck.precheck("comment", ["hey"], { body: "hey" });
      assert.deepEqual(sent.at(-1).body.subject, { body: "hey" });
      const before = sent.length;
      assert.equal((await precheck.precheck("bio", [" "])).verdict, "ok", "a bio with no words is not sent");
      assert.equal(sent.length, before);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("POST /api/ai/moderate with a subject", () => {
  const calls = { moderate: [], pass: [] };
  let verdict = { verdict: "ok", category: null, source: "ai" };
  let passOk = true;
  let POST;
  before(async () => {
    mock.module("@/ai/http", {
      namedExports: {
        aiCaller: async () => ({ userId: "44444444-4444-4444-8444-444444444444" }),
        json: (body, status = 200) => Response.json(body, { status }),
      },
    });
    mock.module("@/ai/moderate", {
      namedExports: {
        moderate: async (userId, kind, texts) => {
          calls.moderate.push({ userId, kind, texts });
          return verdict;
        },
        recheckUnavailable: async () => 0,
        recordPass: async (userId, kind, subject) => {
          calls.pass.push({ userId, kind, subject });
          return passOk;
        },
      },
    });
    mock.module("next/server", { namedExports: { after: () => {} } });
    ({ POST } = await import("../../src/app/api/ai/moderate/route.ts"));
  });
  const send = (body) => POST(new Request("http://localhost/api/ai/moderate", { method: "POST", body: JSON.stringify(body) }));
  const reset = () => {
    calls.moderate.length = 0;
    calls.pass.length = 0;
    verdict = { verdict: "ok", category: null, source: "ai" };
    passOk = true;
  };

  test("the server checks the words of the subject, not the texts the browser listed", async () => {
    reset();
    const subject = { payload: { option: "A", why: "the real words" }, caption: "and a caption" };
    const res = await send({ kind: "entry", texts: ["something harmless"], subject });
    assert.equal(res.status, 200);
    assert.deepEqual(calls.moderate[0].texts, ["and a caption", "the real words", "A"]);
    assert.deepEqual(calls.pass, [{ userId: "44444444-4444-4444-8444-444444444444", kind: "entry", subject }]);
  });

  test("an entry without words still gets its pass", async () => {
    reset();
    verdict = { verdict: "ok", category: null, source: "empty" };
    const res = await send({ kind: "entry", texts: [], subject: { payload: { colors: { background: "#000000" } } } });
    assert.equal(res.status, 200);
    assert.equal(calls.pass.length, 1);
  });

  test("a comment's pass is for its body", async () => {
    reset();
    const res = await send({ kind: "comment", texts: ["hi"], subject: { body: " Loud and clear " } });
    assert.equal(res.status, 200);
    assert.deepEqual(calls.moderate[0].texts, ["Loud and clear"]);
    assert.deepEqual(calls.pass[0].subject, { body: " Loud and clear " });
  });

  test("a hold or a busy answer records no pass", async () => {
    reset();
    verdict = { verdict: "hold", category: "harassment", source: "ai" };
    assert.equal((await (await send({ kind: "comment", texts: [], subject: { body: "x y z" } })).json()).verdict, "hold");
    verdict = { verdict: "busy", category: null, source: "rate_limited" };
    assert.equal((await (await send({ kind: "comment", texts: [], subject: { body: "x y z" } })).json()).verdict, "busy");
    assert.equal(calls.pass.length, 0);
  });

  test("a pass that can't be recorded is an unavailable check, not an ok", async () => {
    reset();
    passOk = false;
    const res = await send({ kind: "comment", texts: [], subject: { body: "fine words" } });
    assert.equal(res.status, 503);
  });

  test("a subject too big for one check, or of the wrong shape, is refused", async () => {
    reset();
    const many = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`line${i}`, `distinct line number ${i}`]));
    assert.equal((await send({ kind: "entry", texts: [], subject: { payload: many } })).status, 413);
    assert.equal((await send({ kind: "entry", texts: [], subject: { body: "a comment shape" } })).status, 400);
    assert.equal((await send({ kind: "bio", texts: [], subject: { body: "x" } })).status, 400);
    assert.equal((await send({ kind: "comment", texts: [] })).status, 400, "no subject and no texts");
    assert.equal(calls.moderate.length, 0);
    assert.equal(calls.pass.length, 0);
  });

  test("bios and Drop text are checked from their texts, with no pass", async () => {
    reset();
    const res = await send({ kind: "drop", texts: ["A title", "A brief"] });
    assert.equal(res.status, 200);
    assert.deepEqual(calls.moderate[0].texts, ["A title", "A brief"]);
    assert.equal(calls.pass.length, 0);
  });
});

describe("recordPass", () => {
  let recordPass;
  before(async () => {
    // The route tests above mock "@/ai/moderate"; this is the real module.
    ({ recordPass } = await import(`../../src/ai/moderate.ts?real=${Date.now()}`));
  });

  test("sends exactly what the publishing RPC will receive", async () => {
    const payload = { option: "A", why: "the real words", n: 1.5, nested: { list: ["x"] } };
    assert.equal(await recordPass("44444444-4444-4444-8444-444444444444", "entry", { payload, caption: null }), true);
    assert.deepEqual(bodies.at(-1), {
      path: "/rest/v1/rpc/record_moderation_pass",
      body: { p_user_id: "44444444-4444-4444-8444-444444444444", p_kind: "entry", p_payload: payload, p_caption: null },
    });
    assert.equal(await recordPass("44444444-4444-4444-8444-444444444444", "comment", { body: " hi " }), true);
    assert.deepEqual(bodies.at(-1).body, { p_user_id: "44444444-4444-4444-8444-444444444444", p_kind: "comment", p_body: " hi " });
  });

  test("before its migration (no record_moderation_pass yet) there is nothing to record", async () => {
    status = 404;
    const body = { code: "PGRST202", message: "Could not find the function public.record_moderation_pass", details: null, hint: null };
    const realEnd = http.ServerResponse.prototype.end;
    http.ServerResponse.prototype.end = function (chunk, ...rest) {
      return realEnd.call(this, this.statusCode === 404 ? JSON.stringify(body) : chunk, ...rest);
    };
    try {
      assert.equal(await recordPass("44444444-4444-4444-8444-444444444444", "comment", { body: "hi" }), true);
    } finally {
      http.ServerResponse.prototype.end = realEnd;
    }
  });

  test("a failed write is reported as false", async () => {
    status = 500;
    assert.equal(await recordPass("44444444-4444-4444-8444-444444444444", "comment", { body: "hi" }), false);
  });
});
