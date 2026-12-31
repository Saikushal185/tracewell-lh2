# Tracewell

Tracewell reviews companies in a Google Sheet and asks whether a conversation about automating a recurring business process would be worthwhile. Each verdict links back to public evidence and names one question that would reduce uncertainty.

[![Checks](https://github.com/Saikushal185/tracewell-lh2/actions/workflows/check.yml/badge.svg)](https://github.com/Saikushal185/tracewell-lh2/actions/workflows/check.yml)

![Tracewell in sample mode with eight fictional companies](docs/dashboard.png)

## Try it

**Live evaluation.** Open the deployment with the reviewer code supplied separately. Follow **Open sheet** and add a company name and its public website in columns A and B. Select **Run now** or wait for the next hourly scan. Open a company to see its evidence and follow-up question. Check columns C–I in the Sheet and **Run history** in the app. A second run skips unchanged rows.

**Local example.** Install Node.js 24 and run the following from a clean checkout.

```sh
npm ci
npm run build
npm start
```

Visit [localhost:4317](http://127.0.0.1:4317). Without live configuration, the app uses eight fictional fixtures and a separate local PostgreSQL database through PGlite. Sample mode does not contact Google, Gemini, Cloudflare or Supabase. Sample evidence and verdicts are explicitly simulated. For local development, use `npm run dev`.

## How a row becomes a verdict

```mermaid
flowchart TD
  schedule[Hourly GitHub integration check] -->|Authenticated POST| api[Fastify API on Render]
  reviewer[Reviewer dashboard] -->|Run now| api
  api -->|Acquire scan lease| db[(Supabase Postgres)]
  api -->|Read input and row IDs| sheet[Google Sheet]
  api --> browser[Playwright via Cloudflare Browser Run]
  browser --> public[Public company and hiring pages]
  api --> github[Linked public GitHub organization]
  browser -->|Save excerpts| db
  github -->|Optional supporting evidence| db
  db -->|Collected signals| judge[Gemini Flash-Lite]
  judge -->|Validate JSON and citations| db
  db -->|Write verdict to matching row| sheet
  db -->|Run status and evidence via API| reviewer
```

- **One deployable service.** TypeScript and Fastify serve the dashboard and start asynchronous scans. The API returns a run ID immediately. Keeping the API and dashboard on one origin avoids a second deployment and cross-origin configuration. A unique database index allows one active scan. A four-minute lease, renewed at each row, releases a crashed run on the next scan.
- **Sheet identity.** The Sheets API uses a dedicated service account, with access to the demo Sheet only. The app assigns UUIDs in column J, replaces copied IDs and hashes the two input cells. It looks the row up again before writing and uses RAW values so model text cannot become a formula. Avoid sorting while an update is in flight. Sheets does not offer a transaction across the final read and write.
- **Browser evidence.** Playwright connects to a remote Chromium browser, waits for page rendering, extracts visible text and follows relevant hiring and operations links when available. A GitHub organization linked from the site can provide an independent public repository count. Not every company has external corroboration. The browser stops at access barriers and does not sign in, solve challenges or use stored sessions.
- **Persistence.** The private `tracewell` schema stores runs, companies, evidence, verdicts and a daily budget. Evidence is saved before judging. A failed model call reuses saved evidence. A failed write to Sheets reuses the saved verdict. Missing input waits for a correction. Transient failures get a retry time without stopping subsequent rows.
- **Judgment.** Gemini receives public excerpts and returns structured JSON. A Zod validator checks the schema and rejects unknown citation IDs. The validation confirms a source exists. Checking whether a source actually supports a claim still requires judgment, so the app displays the cited excerpts.

## What “fit” means

| Verdict | Standard |
| --- | --- |
| Fit | A specific recurring task and evidence of scale or friction support outreach. |
| Possible fit | A plausible process exists but its volume, manual effort or need for automation is uncertain. |
| Not a fit | Evidence directly weakens the case for that process. |
| Insufficient evidence | The accessible material cannot support a reasoned decision. |

A single cited signal caps confidence at Low and cannot earn Fit. Sources from one hostname cap confidence at Medium. Evidence of a company selling automation does not establish that its own processes are manual. An inaccessible website is an operational failure, not a negative verdict.

## Live setup

1. Create a Google Sheet with a tab named **Companies**. Copy the header row below into A1. Leave the output and ID fields to the pipeline. Enable the [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com), create a dedicated service account, and share only this spreadsheet with its email as editor.
2. In a free Supabase Postgres project, apply [schema.sql](schema.sql) as the owner. Use a separate login role for the app. Grant USAGE on schema `tracewell` and SELECT, INSERT, UPDATE on its tables. The app never needs the project owner password. Use the session pooler connection string for the restricted role with no SSL override. The driver verifies the server with the [Supabase root CA](https://supabase.com/docs/guides/platform/ssl-enforcement) in `supabase.crt`.
3. Copy `.env.example` to `.env` for local use. Set the values below. Keep key files outside the repository. Use only accounts with free quotas and no automatic paid upgrades.
4. Run `npm run build` and `npm run preflight`. The check reads Sheet headers, connects to PostgreSQL, checks model metadata, briefly opens a browser session and checks access settings. It does not send a model prompt or write a Sheet row. A metadata check does not guarantee generation quota.
5. Set `MODE=live` and start the app. Add a row, inspect the resulting evidence, and run a second time to confirm it skips unchanged data. Use a clean browser session to verify access.

```text
Company	Website	Status	Fit	Confidence	Reasoning	Evidence	Follow-up question	Last checked (UTC)	Row ID
```

| Setting | Value |
| --- | --- |
| MODE | `demo` for local samples or `live` for real providers. Live mode refuses incomplete configuration. |
| SHEET_ID | The part between /d/ and /edit in the Sheet URL. |
| GOOGLE_APPLICATION_CREDENTIALS | Absolute path to a service account JSON file for local use. |
| GOOGLE_SERVICE_ACCOUNT_JSON | Alternative to the path. Store the JSON as a single secret on Render. |
| DATABASE_URL | Restricted PostgreSQL login with a URL-encoded password. |
| GEMINI_API_KEY, GEMINI_MODEL | [Google AI Studio](https://aistudio.google.com/api-keys) key and a structured-output model. Default is `gemini-3.1-flash-lite`. |
| CF_ACCOUNT_ID, CF_API_TOKEN | Cloudflare account and a scoped token with **Browser Run – Edit** access for [Playwright over CDP](https://developers.cloudflare.com/browser-run/cdp/playwright/). |
| REVIEW_CODE | Random code of at least 12 characters shared privately with the reviewer. |
| SCHEDULE_TOKEN | Separate random secret of at least 24 characters. Never put it in frontend code. |

## Docker, deployment and scheduling

```sh
docker build -t tracewell .
docker run --rm -p 4317:4317 -e MODE=demo tracewell
```

For live deployment, connect this GitHub repository to Render using [render.yaml](render.yaml). Choose the free plan, enter the live environment secrets, and check `/health` for live mode. The multi-stage Docker build runs as a non-root user. The host may need about a minute to wake after inactivity. No production data depends on local disk.

- [Checks](.github/workflows/check.yml) runs on pushes and pull requests. It checks TypeScript and formatting, runs backend and browser tests, builds Docker and smoke-tests the image with fixtures.
- [Scheduled integration scan](.github/workflows/scan.yml) runs at minute 17 of every hour UTC. Set the GitHub Actions variable `APP_URL` to the deployed HTTPS origin and the Actions secret `SCHEDULE_TOKEN` to the same value as the host. The job skips until the URL exists. It checks live mode, starts the deployed pipeline and polls the run. It reports partial results as warnings. GitHub can delay scheduled runs.
- Keep the Sheet, repository, reviewer code and provider secrets separate. Grant the intended reviewer editor access to the Sheet and read access to a private repository. Never use broad public edit access for the Sheet.

## API

Use the reviewer code as a Bearer token in live mode. The dashboard keeps it in tab session storage until sign-out. The scheduler token only authorizes run endpoints.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | /health | Public liveness and mode. |
| POST | /runs | Start a scan. Returns 202 with a run ID, 409 if busy or 429 if throttled. |
| GET | /runs/:id | Read counts, status and the latest progress message. |
| GET | /companies/:id | Inspect a company, verdict and supporting evidence. |
| GET | /overview | List active companies, recent runs and the configured Sheet link. |

## Verification and limits

```sh
npm run lint
npm test
npm run build
npm run test:ui
npm run test:browser
```

UI tests use installed Chrome locally and Chromium in CI. The optional browser smoke test opens Linear in local Chrome and prints source URLs. It does not use Cloudflare credits. The [demo guide](DEMO.md) outlines a 3–5 minute walkthrough.

This is designed for small evaluation sheets. Scans are sequential. A new browser session has a 20-second watchdog and the database reserves at most 20 attempts per UTC day. This leaves headroom under [Cloudflare’s free browser allowance](https://developers.cloudflare.com/browser-run/limits/), but other workloads, provider overhead and account limits still apply. Gemini can rate-limit independently. Use public company data only. No analytics trackers are included.

Removing a Sheet row hides it on the next scan. Historical evidence remains in Postgres until the operator deletes it. Before wider use, add automatic retention, per-user authentication, stronger corroboration checks across related publishers and a durable queue for larger batches. The first extension for research quality would be a curated set of labeled companies to test whether confidence matches real decisions.

