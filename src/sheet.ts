import { JWT } from "google-auth-library";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fingerprint, Issue, type Sheet, type Row } from "./model.js";

export function parseRows(values: string[][]) {
  const used = new Set<string>(),
    updates: { range: string; values: string[][] }[] = [];
  if (
    values[0]?.[0] !== "Company" ||
    values[0]?.[1] !== "Website" ||
    values[0]?.[9] !== "Row ID"
  )
    throw new Issue("Check the Companies tab and column headers.");
  const rows = values.slice(1).flatMap((cells, i) => {
    const [name, website] = [
      String(cells[0] ?? "").trim(),
      String(cells[1] ?? "").trim(),
    ];
    if (!name && !website) return [];
    let id = cells[9] || "";
    if (!z.uuid().safeParse(id).success || used.has(id)) {
      id = randomUUID();
      updates.push({ range: "Companies!J" + (i + 2), values: [[id]] });
    }
    used.add(id);
    return [{ id, name, website, index: i + 2 }];
  });
  return { rows, updates };
}
export function sheetClient() {
  const raw =
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
    readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS!, "utf8");
  let account;
  try {
    account = JSON.parse(raw);
    if (
      account.type !== "service_account" ||
      !account.client_email ||
      !account.private_key
    )
      throw Error();
  } catch {
    throw Error("Expected a Google service account JSON key.");
  }
  return new JWT({
    email: account.client_email,
    key: account.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}
export function googleSheet(auth = sheetClient()): Sheet {
  const base =
    "https://sheets.googleapis.com/v4/spreadsheets/" +
    process.env.SHEET_ID +
    "/values";
  const get = async () =>
    parseRows(
      (
        await auth.request<{ values: string[][] }>({
          url: base + "/Companies!A1:J",
          timeout: 12000,
        })
      ).data.values ?? [],
    );
  const put = async (data: { range: string; values: string[][] }[]) =>
    auth.request({
      url: base + ":batchUpdate",
      method: "POST",
      timeout: 12000,
      data: { valueInputOption: "RAW", data },
    });
  return {
    async read() {
      const { rows, updates } = await get();
      if (updates.length) {
        await put(updates);
        return (await get()).rows;
      }
      return rows;
    },
    async write(row, values) {
      const { rows } = await get();
      const target = rows.find((x) => x.id === row.id);
      if (!target || fingerprint(target) !== fingerprint(row))
        throw new Issue("Input changed. Waiting for the next scan.", 1);
      await put([
        {
          range: "Companies!C" + target.index + ":I" + target.index,
          values: [values],
        },
      ]);
    },
  };
}
