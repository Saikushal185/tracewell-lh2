import "dotenv/config";
import Fastify from "fastify";
import helmet from "@fastify/helmet";
import limits from "@fastify/rate-limit";
import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { database } from "./db.js";
import { googleSheet } from "./sheet.js";
import { collect } from "./sources.js";
import { judge } from "./judge.js";
import { demo } from "./demo.js";
import { processRun } from "./pipeline.js";

const env = process.env;
const live = env.MODE === "live";
if (!live && env.MODE && env.MODE !== "demo")
  throw Error("Use MODE=demo or MODE=live");
if (live) {
  const missing = [
    "SHEET_ID",
    "GEMINI_API_KEY",
    "CF_ACCOUNT_ID",
    "CF_API_TOKEN",
    "DATABASE_URL",
    "REVIEW_CODE",
    "SCHEDULE_TOKEN",
  ].filter((k) => !env[k]);
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON && !env.GOOGLE_APPLICATION_CREDENTIALS)
    missing.push("Google credentials");
  if (missing.length)
    throw Error("Missing live configuration: " + missing.join(", "));
  if (
    env.REVIEW_CODE!.length < 12 ||
    env.SCHEDULE_TOKEN!.length < 24 ||
    env.REVIEW_CODE === env.SCHEDULE_TOKEN
  )
    throw Error("Use distinct, strong review and scheduler credentials");
}
const db = await database(
  live ? env.DATABASE_URL : undefined,
  env.DEMO_PATH || "data",
);
const ctx = live
  ? { db, sheet: googleSheet(), collect, judge, demo: false }
  : demo(db);
if (!live && !(await db.history()).length) {
  const run = await db.acquire("Sample data");
  if (run) await processRun(ctx, run);
}
const app = Fastify({
  bodyLimit: 4096,
  trustProxy: (_address: string, hop: number) => hop === 0,
});
await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null,
    },
  },
});
await app.register(limits, { max: 180, timeWindow: "1 minute" });
const files: Record<string, [string, string]> = {
  "/": ["public/index.html", "text/html; charset=utf-8"],
  "/app.js": ["public/app.js", "application/javascript"],
  "/style.css": ["public/style.css", "text/css"],
  "/mark.svg": ["public/mark.svg", "image/svg+xml"],
  "/inter.woff2": [
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    "font/woff2",
  ],
  "/manrope.woff2": [
    "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
    "font/woff2",
  ],
};
for (const [path, [file, type]] of Object.entries(files))
  app.get(path, async (_, reply) => reply.type(type).send(readFileSync(file)));
app.get("/health", async () => ({ ok: true, mode: live ? "live" : "demo" }));
const matches = (a: string, b: string | undefined) =>
  !!b &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
app.addHook("onSend", async (_, reply, payload) => {
  reply
    .header("X-Robots-Tag", "noindex, nofollow")
    .header("Cache-Control", "no-store");
  return payload;
});
app.register(async (api) => {
  api.addHook("preHandler", async (req, reply) => {
    const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
    if (!live) return;
    if (matches(token, env.REVIEW_CODE)) return;
    if (matches(token, env.SCHEDULE_TOKEN) && req.url.startsWith("/runs"))
      return;
    return reply.code(401).send({ message: "Enter a valid reviewer code." });
  });
  api.get("/overview", async () => ({
    companies: await db.list(),
    runs: await db.history(),
    sheet: live
      ? "https://docs.google.com/spreadsheets/d/" + env.SHEET_ID + "/edit"
      : null,
  }));
  api.get("/companies/:id", async (req, reply) => {
    const id = (req.params as any).id;
    return (
      (await db.list()).find((c) => c.id === id) ??
      reply.code(404).send({ message: "Company not found." })
    );
  });
  api.get("/runs/:id", async (req, reply) => {
    const id = (req.params as any).id;
    return (
      (z.uuid().safeParse(id).success && (await db.run(id))) ||
      reply.code(404).send({ message: "Run not found." })
    );
  });
  api.post(
    "/runs",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const origin =
        live &&
        matches(req.headers.authorization || "", "Bearer " + env.SCHEDULE_TOKEN)
          ? "Scheduled"
          : "Manual";
      const run = await db.acquire(origin);
      if (!run)
        return reply.code(409).send({ message: "A scan is already running." });
      void processRun(ctx, run).catch(() =>
        console.error("Could not finalize scan", run.id),
      );
      return reply.code(202).send(run);
    },
  );
});
app.setNotFoundHandler((_, reply) =>
  reply
    .code(404)
    .type("text/html")
    .send('<h1>Page not found</h1><a href="/">Return to Tracewell</a>'),
);
app.setErrorHandler((error, req, reply) => {
  const status = (error as any).statusCode || 500;
  reply.code(status).send({
    message:
      status === 429
        ? "Please wait a minute before retrying."
        : "Request failed. Please try again.",
  });
});
await app.listen({
  port: Number(env.PORT || 4317),
  host: env.HOST || "127.0.0.1",
});
console.log(
  "Tracewell listening on port " +
    (env.PORT || 4317) +
    " in " +
    (live ? "live" : "demo") +
    " mode",
);
for (const s of ["SIGINT", "SIGTERM"])
  process.once(s, async () => {
    await app.close();
    await db.close();
  });
