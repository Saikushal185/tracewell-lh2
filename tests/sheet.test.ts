import { test } from "node:test";
import assert from "node:assert/strict";
import { googleSheet } from "../src/sheet.js";
import { JWT } from "google-auth-library";
import { randomUUID } from "node:crypto";

test("write targets the row ID after a sort and rejects mid-scan edits", async () => {
  const id = randomUUID();
  const values = [
    ["Company", "Website", "", "", "", "", "", "", "", "Row ID"],
    ["Example", "example.com", "", "", "", "", "", "", "", id],
    ["Other", "other.com", "", "", "", "", "", "", "", randomUUID()],
  ];
  const writes: any[] = [];
  const auth = {
    request: async ({ method, data }: any) => {
      if (method === "POST") writes.push(data);
      return { data: { values } };
    },
  } as unknown as JWT;
  const sheet = googleSheet(auth);
  const [row] = await sheet.read();
  [values[2], values[1]] = [values[1], values[2]];
  await sheet.write(row, [
    "Synced",
    "Fit",
    "Medium",
    "=sample",
    "Evidence",
    "Question",
    "Date",
  ]);
  assert.equal(writes[0].data[0].range, "Companies!C3:I3");
  assert.equal(writes[0].valueInputOption, "RAW");
  values[2][1] = "another.org";
  await assert.rejects(sheet.write(row, ["stale"]), /Input changed/);
  assert.equal(writes.length, 1);
});
