import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "../src/db.js";
import { parseRows } from "../src/sheet.js";
import {
  validateVerdict,
  Issue,
  type Signal,
  type Verdict,
} from "../src/model.js";
import { processRun } from "../src/pipeline.js";
import { publicUrl, snippet } from "../src/sources.js";

test("ignore soft 404 and verification pages even with long footer text", () => {
  const text = "Operations staff manually verify invoices before each payout.";
  assert.equal(
    snippet(
      "That page does not exist. It may have moved or changed address.\n" +
        text,
    ),
    "",
  );
  assert.equal(snippet("Checking your browser\n" + text), "");
  assert.equal(snippet(text), text);
});

const signals: Signal[] = [
  {
    id: "S1",
    method: "browser",
    url: "https://example.com",
    source: "Jobs",
    excerpt: "Agents transfer forms manually.",
  },
];
const v: Verdict = {
  fit: "Fit",
  confidence: "High",
  cites: ["S1"],
  reason: "Repeated entry needs verification.",
  question: "How many forms per day?",
};
test("rejects invented citations and reduces confidence for one signal", () => {
  const result = validateVerdict(v, signals);
  assert.equal(result.confidence, "Low");
  assert.equal(result.fit, "Possible fit");
  assert.throws(() => validateVerdict({ ...v, cites: ["S2"] }, signals));
});
test("only allow public websites", async () => {
  const resolver = async () => ["93.184.216.34"];
  for (const input of [
    "file:///x",
    "data:,x",
    "https://user:password@example.com",
    "http://localhost",
    "http://foo.local",
    "https://example.org:3000",
  ])
    await assert.rejects(publicUrl(input, resolver));
  await assert.rejects(publicUrl("example.com", async () => ["127.0.0.1"]));
  await assert.rejects(
    publicUrl("example.org", async () => ["::ffff:192.168.1.1"]),
  );
  assert.equal(
    await publicUrl("example.com?secret=test", resolver),
    "https://example.com/",
  );
});
test("sheet rows keep their identity when sorted, blanks and copied IDs are handled", () => {
  const id = randomUUID();
  const input = [
    ["Company", "Website", "", "", "", "", "", "", "", "Row ID"],
    [],
    ["A", "a.org", "", "", "", "", "", "", "", id],
    ["B", "b.org", "", "", "", "", "", "", "", id],
  ];
  const { rows, updates } = parseRows(input);
  assert.equal(rows[0].index, 3);
  assert.equal(rows[0].id, id);
  assert.notEqual(rows[1].id, id);
  assert.equal(updates[0].range, "Companies!J4");
  assert.throws(() => parseRows([["Company", "URL"]]));
});
test("PostgreSQL pipeline recovery and idempotency", async (t) => {
  const db = await database();
  t.after(() => db.close());
  const a = { name: "A", website: "a.org", id: randomUUID() },
    b = { name: "B", website: "b.org", id: randomUUID() },
    c = { name: "C", website: "", id: randomUUID() };
  let input = [a, b, c],
    collected = 0,
    judged = 0,
    writes = 0,
    fail = true;
  const ctx = {
    db,
    demo: false,
    sheet: {
      read: async () => input,
      write: async (row: typeof a) => {
        if (fail && row.id === b.id) throw Error("offline");
        writes++;
      },
    },
    collect: async (row: typeof a) => {
      collected++;
      if (row.id === a.id) throw new Issue("blocked", 5);
      return signals;
    },
    judge: async () => {
      judged++;
      return validateVerdict(v, signals);
    },
  };
  const scan = async () => {
    const run = await db.acquire("test");
    assert.ok(run);
    assert.equal(await db.acquire("race"), undefined);
    await processRun(ctx, run);
    return run;
  };
  assert.equal((await scan()).errors, 3);
  const rows = await db.list();
  assert.equal(rows.find((x) => x.id === c.id)?.status, "needs input");
  assert.equal(rows.find((x) => x.id === b.id)?.status, "pending sync");
  assert.equal(judged, 1);
  assert.equal(collected, 2);
  fail = false;
  await db.state(b.id, "pending sync");
  input.reverse();
  assert.equal((await scan()).processed, 1);
  assert.equal(judged, 1);
  assert.equal(collected, 2);
  assert.equal((await scan()).skipped, 3);
  c.website = "c.org";
  assert.equal((await scan()).processed, 1);
  assert.equal((await db.list()).length, 3);
  b.website = "b2.org";
  assert.equal((await scan()).processed, 1);
  assert.equal(judged, 3);
  input = [b];
  assert.equal((await scan()).skipped, 1);
  assert.equal((await db.list()).length, 1);
  assert.equal(writes, 5);
  for (let i = 0; i < 16; i++) assert.equal(await db.reserve(), true);
  assert.equal(await db.reserve(), false);
});
