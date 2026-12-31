import "dotenv/config";
import { database } from "../dist/db.js";
import { GoogleAuth } from "google-auth-library";
import { remote } from "../dist/sources.js";
const env = process.env;
async function check(name, required, probe) {
  const missing = required.filter((key) => !env[key]);
  if (missing.length) {
    console.log(name + " — missing " + missing.join(", "));
    process.exitCode = 1;
    return;
  }
  try {
    await probe();
    console.log(name + " — OK");
  } catch (error) {
    console.log(
      name + " — check access and configuration",
      Number(error?.response?.status) || "",
    );
    process.exitCode = 1;
  }
}
await check("Database", ["DATABASE_URL"], async () => {
  const db = await database(env.DATABASE_URL);
  try {
    await db.history();
  } finally {
    await db.close();
  }
});
await check(
  "Sheet",
  [
    "SHEET_ID",
    env.GOOGLE_SERVICE_ACCOUNT_JSON
      ? "GOOGLE_SERVICE_ACCOUNT_JSON"
      : "GOOGLE_APPLICATION_CREDENTIALS",
  ],
  async () => {
    const auth = new GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      ...(env.GOOGLE_SERVICE_ACCOUNT_JSON
        ? { credentials: JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) }
        : {}),
    });
    const r = await auth.request({
      url:
        "https://sheets.googleapis.com/v4/spreadsheets/" +
        env.SHEET_ID +
        "/values/Companies!A1:J1",
      timeout: 10000,
    });
    if (r.data.values[0][9] !== "Row ID") throw Error();
  },
);
await check("Gemini", ["GEMINI_API_KEY"], async () => {
  const r = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      (env.GEMINI_MODEL || "gemini-3.1-flash-lite"),
    {
      headers: { "x-goog-api-key": env.GEMINI_API_KEY },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!r.ok) throw { response: r };
});
await check("Cloudflare", ["CF_ACCOUNT_ID", "CF_API_TOKEN"], async () => {
  const browser = await remote();
  try {
    await browser.version();
  } finally {
    await browser.close();
  }
});
await check("Access controls", ["REVIEW_CODE", "SCHEDULE_TOKEN"], async () => {
  if (
    env.REVIEW_CODE.length < 12 ||
    env.SCHEDULE_TOKEN.length < 24 ||
    env.REVIEW_CODE === env.SCHEDULE_TOKEN
  )
    throw Error();
});
