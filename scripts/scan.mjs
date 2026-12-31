const { APP_URL, SCHEDULE_TOKEN } = process.env;
if (!SCHEDULE_TOKEN || !APP_URL?.startsWith("https://"))
  throw Error("Missing secure scheduler configuration");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function request(path, method = "GET") {
  const response = await fetch(new URL(path, APP_URL), {
    method,
    headers: { Authorization: "Bearer " + SCHEDULE_TOKEN },
    redirect: "error",
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw Error("Deployment returned " + response.status);
  return response.json();
}
if ((await request("/health")).mode !== "live")
  throw Error("Deployment is not live");
let run = await request("/runs", "POST");
for (let i = 0; i < 66 && run.status === "running"; i++) {
  await sleep(5000);
  run = await request("/runs/" + run.id);
}
console.log(
  run.id,
  run.status,
  run.processed,
  "synced",
  run.skipped,
  "skipped",
  run.errors,
  "errors",
);
if (!["complete", "partial"].includes(run.status))
  throw Error("Scan did not finish");
if (run.errors)
  console.log(
    "::warning::One or more rows need attention. Review the dashboard.",
  );
