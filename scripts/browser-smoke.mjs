import { chromium } from "playwright-core";
import { collect } from "../dist/sources.js";
const site = process.argv[2] || "https://linear.app";
const signals = await collect({ website: site }, () =>
  chromium.launch({ channel: "chrome", headless: true, chromiumSandbox: true }),
);
console.log(
  signals.map(({ source, url, method }) => ({ source, url, method })),
);
if (!signals.some((s) => s.method === "browser"))
  throw Error("No usable browser evidence.");
