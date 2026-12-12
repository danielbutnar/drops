// The account-free room vote route (src/app/api/live/[id]/vote/route.ts) against a fake
// Supabase REST server on 127.0.0.1: no network, no database. Fictional ids only.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";

const DROP = "11111111-1111-4111-8111-111111111111";
const ENTRY = "22222222-2222-4222-8222-222222222222";
const device = (n) => `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`;

const writes = [];
let failWith = null; // { status, body } returned by the next room_votes write
let noColumn = false; // the database before its migration: no voter_key column

const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://fake");
  const reply = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const one = (row) => (String(req.headers.accept ?? "").includes("vnd.pgrst.object") ? row : [row]);
  if (url.pathname === "/rest/v1/drops") {
    return reply(200, one({ status: "live", phase: "open", final_shortlist: [], final_started_at: null, closed_at: null }));
  }
  if (url.pathname === "/rest/v1/entries") return reply(200, [{ id: ENTRY }]);
  if (url.pathname === "/rest/v1/room_votes" && req.method === "POST") {
    const body = JSON.parse(raw);
    const row = Array.isArray(body) ? body[0] : body;
    writes.push(row);
    if (noColumn && "voter_key" in row) {
      return reply(400, { code: "PGRST204", message: "Could not find the 'voter_key' column of 'room_votes' in the schema cache", details: null, hint: null });
    }
    if (failWith) {
      const f = failWith;
      failWith = null;
      return reply(f.status, f.body);
    }
    return reply(201, [{ entry_id: row.entry_id, created_at: new Date().toISOString() }]);
  }
  return reply(404, { message: "not found" });
});

let POST;
let roomNetwork;
before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.SUPABASE_SECRET_KEY = "unit-test-secret-not-real";
  ({ POST } = await import("../../src/app/api/live/[id]/vote/route.ts"));
  ({ roomNetwork } = await import("../../src/lib/server/roomVotes.ts"));
});
after(() => server.close());

const vote = (n, ip) =>
  POST(
    new Request(`http://localhost/api/live/${DROP}/vote`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` },
      body: JSON.stringify({ entry_id: ENTRY, device_id: device(n) }),
    }),
    { params: Promise.resolve({ id: DROP }) },
  );

test("a counted vote carries a keyed hash of the network, never the address", async () => {
  const res = await vote(1, "198.51.100.7");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).counted, true);
  const row = writes.at(-1);
  assert.match(row.voter_key, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(row).includes("198.51.100.7"));
  await vote(2, "198.51.100.7");
  assert.equal(writes.at(-1).voter_key, row.voter_key, "same network, same key");
  await vote(3, "203.0.113.9");
  assert.notEqual(writes.at(-1).voter_key, row.voter_key, "another network, another key");
});

test("the database's per-network cap answers 429 rate_limited", async () => {
  failWith = { status: 400, body: { code: "P0001", message: "room_network_cap", details: null, hint: null } };
  const res = await vote(4, "198.51.100.7");
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "rate_limited");
  assert.ok(res.headers.get("retry-after"));
});

test("any other write error is still 503 unavailable", async () => {
  failWith = { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } };
  const res = await vote(5, "198.51.100.7");
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "unavailable");
});

test("an IPv6 network is its /64: addresses inside it share one key", async () => {
  assert.equal(roomNetwork("2001:db8:1:2::1"), "2001:db8:1:2::/64");
  assert.equal(roomNetwork("2001:0db8:0001:0002:abcd:ef01:2345:6789"), "2001:db8:1:2::/64");
  assert.equal(roomNetwork("[2001:DB8:1:2::99]"), "2001:db8:1:2::/64");
  assert.equal(roomNetwork("2001:db8::7"), "2001:db8:0:0::/64");
  assert.notEqual(roomNetwork("2001:db8:1:3::1"), roomNetwork("2001:db8:1:2::1"));
  assert.equal(roomNetwork("::ffff:198.51.100.7"), "198.51.100.7");
  assert.equal(roomNetwork("198.51.100.7"), "198.51.100.7");
  await vote(6, "2001:db8:1:2::1");
  const first = writes.at(-1).voter_key;
  await vote(7, "2001:db8:1:2:ffff::2");
  assert.equal(writes.at(-1).voter_key, first, "a second address in the same /64, same key");
});

test("before its migration (no voter_key column) the vote still counts", async () => {
  noColumn = true;
  try {
    const res = await vote(8, "198.51.100.8");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).counted, true);
    assert.equal("voter_key" in writes.at(-1), false, "written again without the key");
  } finally {
    noColumn = false;
  }
});
