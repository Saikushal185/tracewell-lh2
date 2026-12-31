import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { chromium, type Browser } from "playwright-core";
import { Issue, type Signal, type Row } from "./model.js";

export async function publicUrl(
  input: string,
  resolve = async (host: string) =>
    (await lookup(host, { all: true })).map((x) => x.address),
) {
  const bad = new Issue("Use a public HTTP or HTTPS company website.", 0);
  let u: URL;
  try {
    u = new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : "https://" + input,
    );
  } catch {
    throw bad;
  }
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port ||
    !u.hostname.includes(".") ||
    u.hostname.endsWith(".local") ||
    u.hostname.endsWith(".localhost")
  )
    throw bad;
  const addresses = await resolve(u.hostname);
  if (
    !addresses.length ||
    addresses.some((ip) => ipaddr.process(ip).range() !== "unicast")
  )
    throw bad;
  u.hash = "";
  u.search = "";
  return u.href;
}
// The free Browser Run plan allows one browser launch every 20 seconds.
// Scans run sequentially under the database lease.
let nextLaunch = 0;
export async function remote() {
  const wait = nextLaunch - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  nextLaunch = Date.now() + 21000;
  const browser = await chromium.connectOverCDP(
    "wss://api.cloudflare.com/client/v4/accounts/" +
      process.env.CF_ACCOUNT_ID +
      "/browser-run/devtools/browser",
    {
      headers: { Authorization: "Bearer " + process.env.CF_API_TOKEN },
      timeout: 30000,
    },
  );
  nextLaunch = Date.now() + 21000;
  return browser;
}
export function snippet(text: string) {
  // Some sites return HTTP 200 while showing an error page.
  if (
    /that page does not exist|page (?:was )?not found|page (?:couldn.t|could not) be found|verify (that )?you.re human|human verification|complete the captcha|checking your browser|just a moment\.\.\./i.test(
      text.slice(0, 2500),
    )
  )
    return "";
  const lines = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 35 &&
        s.length <= 650 &&
        !/cookies|privacy policy|terms of use|@/i.test(s),
    );
  const relevant = lines.filter((s) =>
    /operat|process|customer|workflow|support|manual|review|request|onboard|document|hiring|team|data|transaction/i.test(
      s,
    ),
  );
  return [...new Set([...relevant, ...lines])].join(" ").slice(0, 1000);
}
export async function collect(
  row: Row,
  launch: () => Promise<Browser> = remote,
) {
  const url = await publicUrl(row.website),
    browser = await launch();
  const signals: Signal[] = [];
  let org = "";
  const deadline = setTimeout(
    () => void browser.close().catch(() => {}),
    20000,
  );
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    const checked = new Map<string, Promise<string>>();
    await context.route("**/*", async (route) => {
      const req = route.request();
      try {
        const u = new URL(req.url());
        if (
          !["GET", "HEAD"].includes(req.method()) ||
          !["document", "script", "stylesheet", "xhr", "fetch"].includes(
            req.resourceType(),
          ) ||
          /\/(login|sign-?in|captcha)(\/|$)/i.test(u.pathname)
        )
          return await route.abort();
        if (!checked.has(u.origin)) checked.set(u.origin, publicUrl(u.origin));
        await checked.get(u.origin);
        await route.continue();
      } catch {
        await route.abort().catch(() => {});
      }
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const visit = async (target: string, label: string) => {
      const response = await page.goto(target, {
        waitUntil: "commit",
        timeout: 12000,
      });
      if (!response?.ok()) return false;
      // Read rendered content even if slow third-party scripts delay DOMContentLoaded.
      await page
        .waitForFunction(
          () =>
            document.readyState !== "loading" &&
            document.body?.innerText.length > 250,
          undefined,
          { timeout: 4500 },
        )
        .catch(() => {});
      await page.waitForTimeout(650);
      const text = await page.locator("body").innerText({ timeout: 2500 });
      const excerpt = snippet(text);
      if (!excerpt) return false;
      signals.push({
        id: "S" + (signals.length + 1),
        url: await publicUrl(page.url()),
        source: label,
        excerpt,
        method: "browser",
      });
      return true;
    };
    if (await visit(url, "Company website")) {
      const links = await page.locator("a[href]").evaluateAll((as) =>
        as.map((a) => ({
          url: (a as HTMLAnchorElement).href,
          text: a.textContent?.trim() || "",
        })),
      );
      org =
        links
          .map(
            (a) =>
              a.url.match(/^https:\/\/github\.com\/([a-z0-9-]+)(?:\/|$)/i)?.[1],
          )
          .find(Boolean) || "";
      const seen = new Set([page.url()]);
      for (const [re, label] of [
        [/careers|jobs|hiring/i, "Hiring"],
        [
          /help center|support|customer stories|customers|solutions|how it works|features|product/i,
          "Operations",
        ],
      ] as const) {
        const link = links.find((a) => {
          try {
            const u = new URL(a.url);
            return (
              re.test(a.text + " " + u.pathname) &&
              !seen.has(a.url) &&
              !u.hash &&
              (u.hostname === new URL(url).hostname ||
                u.hostname === new URL(page.url()).hostname ||
                /\.(greenhouse\.io|lever\.co|ashbyhq\.com)$/.test(u.hostname))
            );
          } catch {
            return false;
          }
        });
        if (link) {
          seen.add(link.url);
          await visit(await publicUrl(link.url), label).catch(() => false);
        }
      }
    }
  } catch (error) {
    if (!signals.length) throw error;
  } finally {
    clearTimeout(deadline);
    await browser.close().catch(() => {});
  }
  if (org && signals.length) {
    try {
      const r = await fetch("https://api.github.com/orgs/" + org, {
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      if (r.ok) {
        const data = (await r.json()) as {
          public_repos: number;
          login: string;
        };
        if (Number.isInteger(data.public_repos))
          signals.push({
            id: "S" + (signals.length + 1),
            source: "GitHub organization",
            url: "https://github.com/" + org,
            excerpt:
              data.login +
              " has " +
              data.public_repos +
              " public repositories. This is a technical footprint, not evidence of manual work.",
            method: "public API",
          });
      }
    } catch {
      /* Optional corroboration can fail without losing browser evidence. */
    }
  }
  return signals;
}
