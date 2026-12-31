const $ = (s) => document.querySelector(s);
const paths = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  history: "M3 4v6h6 M3 10a9 9 0 1 1 2 8 M12 7v5l3 2",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2 M12 17h.01",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  sheet: "M5 2h9l5 5v15H5z M14 2v6h5 M8 12h8v6H8z M8 15h8 M12 12v6",
  external: "M14 3h7v7 M21 3 11 13 M10 5H4v15h15v-6",
  play: "M6 4a1 1 0 0 1 1.5-.9l13 8a1 1 0 0 1 0 1.8l-13 8A1 1 0 0 1 6 20z",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0 M16 16l5 5",
  filter: "M3 7h3m4 0h11 M3 17h11m4 0h3 M6 5h4v4H6z M14 15h4v4h-4z",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  x: "M6 6l12 12M6 18 18 6",
  building: "M3 21h18 M5 21V4h10v17 M15 9h5v12 M9 8h2 M9 12h2 M9 16h2",
  check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 12l3 3 5-6",
  maybe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 2v20 M15 6l3 3 M15 11l4 4 M15 16l1 1",
  layers: "M2 7 12 2l10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  link: "M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2 M14 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
  (k === "play" ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
document
  .querySelectorAll("i[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (ch) => "&#" + ch.charCodeAt(0) + ";");
const pretty = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const site = (s) => s.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0];
const ago = (d) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(d)) / 60000));
  return m < 1
    ? "Just now"
    : m < 60
      ? m + " min ago"
      : m < 1440
        ? Math.floor(m / 60) + " hr ago"
        : Math.floor(m / 1440) + " d ago";
};
const marks = [
  "M12 3v18 M3 12h18 M5.6 5.6l12.8 12.8 M5.6 18.4 18.4 5.6",
  "M4 18 11 5v14L20 5v14",
  "M3 16c-3-7 16-15 18-9s-15 17-18 9 M5 12a7 7 0 1 1 14 0 7 7 0 1 1-14 0",
  "M6 19V5h13 M6 12h9 M12 5 6 11",
  "M4 18V6l8 8 8-8v12",
  "M17 5a8 8 0 1 0 0 14M18 9a4 4 0 1 0 0 6",
  "M5 7h12l-3-3 M19 17H7l3 3 M4 12h16",
  "M5 6h14M12 6v13M5 11h14",
];

function logo(c) {
  const i = sample ? Number(c.id.slice(-1)) % 8 : c.id.charCodeAt(0) % 8;
  return (
    '<span class="logo logo-' +
    i +
    '" aria-hidden="true">' +
    (sample
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        marks[i] +
        '"/></svg>'
      : esc(c.name[0] || "?")) +
    "</span>"
  );
}
let sample = true,
  companies = [],
  runs = [],
  sheet = null,
  page = 0,
  ready = false,
  code = sessionStorage.getItem("review") || "",
  timer;
const dialog = $("dialog");
function modal(title, body) {
  $("#dialogTitle").textContent = title;
  $("#detail").innerHTML = body;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
$("#close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left)
    dialog.close();
};
const filter = $("#fit"),
  search = $("#search");
filter.insertAdjacentHTML(
  "beforebegin",
  '<span id="filterLabel">All verdicts</span>',
);
function notice(s = "") {
  $("#alert").hidden = !s;
  $("#alert").textContent = s;
}
function badge(s) {
  return (
    '<span class="badge ' +
    (["Fit", "complete", "synced"].includes(s)
      ? "green"
      : ["Possible fit", "running", "retry", "partial"].includes(s)
        ? "gold"
        : ["Not a fit", "failed", "interrupted", "needs input"].includes(s)
          ? "red"
          : "") +
    '">' +
    esc(pretty(s)) +
    "</span>"
  );
}
function conf(s) {
  const n = ["Low", "Medium", "High"].indexOf(s) + 1;
  return !n
    ? "—"
    : '<span class="confidence ' +
        ["", "blue", "gold", "green"][n] +
        '"><b aria-hidden="true">' +
        [0, 1, 2]
          .map((i) => '<em class="' + (i < n ? "filled" : "") + '" ></em>')
          .join("") +
        "</b>" +
        s +
        "</span>";
}
function openCompany(c) {
  const v = c.result;
  modal(
    c.name || "Unnamed company",
    "<p>" +
      esc(site(c.website)) +
      '</p><br><div class="legend">' +
      badge(v?.fit || c.status) +
      conf(v?.confidence) +
      "</div><h3>Sync status</h3><p>" +
      esc(pretty(c.status)) +
      " · " +
      esc(ago(c.updated)) +
      "</p>" +
      (c.note
        ? "<p>" +
          esc(c.note) +
          (c.retry_at
            ? " Next eligible scan after " +
              new Date(c.retry_at).toLocaleTimeString() +
              "."
            : "") +
          "</p>"
        : "") +
      (v
        ? "<h3>Why this verdict?</h3><p>" +
          esc(v.reason) +
          "</p><h3>Follow-up question</h3><p>" +
          esc(v.question) +
          "</p>"
        : "") +
      "<h3>Evidence " +
      (sample ? "· Sample data" : "") +
      "</h3>" +
      ((c.signals || [])
        .map(
          (s) =>
            "<article><strong>" +
            (sample || !/^https?:\/\//.test(s.url)
              ? esc(s.source)
              : '<a target="_blank" rel="noopener noreferrer" href="' +
                esc(s.url) +
                '">' +
                esc(s.source) +
                " " +
                icon("external") +
                "</a>") +
            "</strong><p>" +
            esc(s.excerpt) +
            "</p><p>" +
            esc(s.method) +
            (v?.cites.includes(s.id) ? " · Cited" : "") +
            "</p></article>",
        )
        .join("") || "<p>No evidence collected yet.</p>"),
  );
}
function table() {
  $("#filterLabel").textContent = filter.selectedOptions[0].textContent;
  const rows = companies.filter(
    (c) =>
      (c.name + " " + c.website)
        .toLowerCase()
        .includes(search.value.toLowerCase().trim()) &&
      (!filter.value || (c.result?.fit || "Pending") === filter.value),
  );
  const start = page * 8;
  if (start >= rows.length && page) {
    page = 0;
    return table();
  }
  $("#count").textContent = rows.length;
  $("#results").innerHTML = rows.length
    ? "<table><thead><tr>" +
      ["Company", "Verdict", "Confidence", "Evidence", "Last updated", ""]
        .map((s) => "<th>" + s + "</th>")
        .join("") +
      "</tr></thead><tbody>" +
      rows
        .slice(start, start + 8)
        .map(
          (c) =>
            '<tr><td><div class="company">' +
            logo(c) +
            '<div><button class="open">' +
            esc(c.name || "Unnamed") +
            "</button><small>" +
            esc(site(c.website) || "Website needed") +
            "</small></div></div></td><td>" +
            badge(c.result?.fit || c.status) +
            "</td><td>" +
            conf(c.result?.confidence) +
            '</td><td><span class="sources">' +
            icon("layers") +
            " " +
            (c.signals?.length || 0) +
            ' signals</span></td><td><time title="' +
            esc(new Date(c.updated).toLocaleString()) +
            '">' +
            ago(c.updated) +
            "</time></td><td>" +
            icon("right") +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table>"
    : '<div class="empty"><h2>' +
      (companies.length ? "No matches" : "No companies yet") +
      "</h2><p>" +
      (companies.length
        ? "Try a different company name or verdict."
        : "Add a name and website to the Sheet, then run a scan.") +
      "</p></div>";
  document
    .querySelectorAll(".open")
    .forEach((b, i) => (b.onclick = () => openCompany(rows[start + i])));
  $("#foot").innerHTML =
    "<span>Showing " +
    (rows.length ? start + 1 : 0) +
    "–" +
    Math.min(rows.length, start + 8) +
    " of " +
    rows.length +
    ' companies</span><div class="pages"><button aria-label="Previous page" ' +
    (page ? "" : "disabled") +
    ">" +
    icon("left") +
    '</button><button aria-label="Next page" ' +
    (start + 8 < rows.length ? "" : "disabled") +
    ">" +
    icon("right") +
    "</button></div>";
  document.querySelectorAll(".pages button").forEach(
    (b, i) =>
      (b.onclick = () => {
        page += i ? 1 : -1;
        table();
      }),
  );
}
function draw() {
  const hist = location.hash === "#history";
  $("#history").hidden = !ready || !hist;
  $("#overview").hidden = !ready || hist;
  $("#historyNav").classList.toggle("on", hist);
  $("#companiesNav").classList.toggle("on", !hist);
  $("h1").textContent = hist ? "Run history" : "Company intelligence";
  document.title = (hist ? "Run history" : "Companies") + " · Tracewell";
  $(".actions").hidden = !ready;
  if (!ready) return;
  const latest = runs[0],
    busy = latest?.display_status === "running";
  $("#run").disabled = busy;
  $("#run span").textContent = busy ? "Running…" : "Run now";
  $("#sheet span").textContent = sample ? "Sample sheet" : "Open sheet";
  $("#last").classList.toggle(
    "warn",
    !latest ||
      ["failed", "partial", "interrupted"].includes(latest.display_status),
  );
  $("#last").textContent = busy
    ? latest.message || "Scanning for new rows…"
    : !latest
      ? "Ready for the first scan"
      : (sample ? "Sample scan" : "Last scan") +
        " · " +
        ago(latest.finished || latest.started) +
        " · " +
        pretty(latest.display_status);
  const n = companies.length,
    count = (fit) => companies.filter((c) => c.result?.fit === fit).length,
    pct = (x) => (n ? Math.round((x / n) * 100) + "% of total" : "No results");
  const stats = [
    [
      "Total companies",
      n,
      companies.filter((c) => c.status === "synced").length + " synced",
      "purple",
      "building",
    ],
    ["Fit", count("Fit"), pct(count("Fit")), "green", "check"],
    [
      "Possible fit",
      count("Possible fit"),
      pct(count("Possible fit")),
      "gold",
      "maybe",
    ],
    [
      "Signals collected",
      companies.reduce((a, c) => a + (c.signals?.length || 0), 0),
      "Across all rows",
      "blue",
      "layers",
    ],
  ];
  $("#metrics").innerHTML = stats
    .map(
      ([name, num, extra, tone, k]) =>
        '<div class="stat ' +
        tone +
        '"><div class="stat-head">' +
        name +
        "<i>" +
        icon(k) +
        '</i></div><div class="stat-body"><strong>' +
        num +
        "</strong><small>" +
        extra +
        "</small></div></div>",
    )
    .join("");
  table();
  $("#history").innerHTML =
    "<h2>Recent scans</h2>" +
    (runs.length
      ? "<table><thead><tr><th>Started</th><th>Trigger</th><th>Status</th><th>Synced</th><th>Skipped</th><th>Errors</th></tr></thead><tbody>" +
        runs
          .map(
            (r) =>
              "<tr><td>" +
              new Date(r.started).toLocaleString() +
              '<br><small class="muted">' +
              esc(r.message) +
              "</small></td><td>" +
              esc(r.origin) +
              "</td><td>" +
              badge(r.display_status) +
              "</td><td>" +
              r.processed +
              "</td><td>" +
              r.skipped +
              "</td><td>" +
              r.errors +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table>"
      : '<div class="empty">No scans yet.</div>');
}
async function api(path, method = "GET") {
  const res = await fetch(path, {
    method,
    headers: { Authorization: "Bearer " + code },
  });
  if (res.status === 401) {
    ready = false;
    $("#login").hidden = false;
    $("#last").textContent = "Reviewer access required";
    draw();
    throw Error(code ? "The reviewer code was not accepted." : "");
  }
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Please wait a minute and retry."
        : res.status === 409
          ? "A scan is already running."
          : "Cannot load workspace. Check your connection and retry.",
    );
  return res.json();
}
async function update(watch = false) {
  clearTimeout(timer);
  try {
    const data = await api("/overview");
    ({ companies, runs, sheet } = data);
    ready = true;
    $("#login").hidden = true;
    draw();
    const busy = runs[0]?.display_status === "running";
    if (watch && !busy)
      notice(
        (sample ? "Sample scan · " : "") +
          runs[0].message +
          " " +
          runs[0].processed +
          " synced, " +
          runs[0].skipped +
          " skipped, " +
          runs[0].errors +
          " errors.",
      );
    timer = setTimeout(() => update(busy), busy ? 1100 : 45000);
  } catch (e) {
    notice(e.message);
    if ($("#login").hidden) timer = setTimeout(() => update(watch), 6000);
  }
}
$("#run").onclick = async () => {
  notice();
  $("#run").disabled = true;
  try {
    await api("/runs", "POST");
    await update(true);
  } catch (e) {
    notice(e.message);
    $("#run").disabled = false;
  }
};
$("form").onsubmit = async (e) => {
  e.preventDefault();
  code = $("form input").value.trim();
  notice();
  await update();
  if (ready) {
    sessionStorage.setItem("review", code);
    $("form input").value = "";
  }
};
search.oninput = filter.onchange = () => {
  page = 0;
  table();
};
window.onhashchange = draw;
$("#sheet").onclick = () => {
  if (sheet) window.open(sheet, "_blank", "noopener,noreferrer");
  else
    modal(
      "Sample sheet",
      "<p>These fictional rows are stored locally. Live mode reads and updates Google Sheets.</p><br><table><thead><tr><th>Company</th><th>Website</th></tr></thead><tbody>" +
        companies
          .map(
            (c) =>
              "<tr><td>" +
              esc(c.name) +
              "</td><td>" +
              esc(site(c.website)) +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table>",
    );
};
$("#privacy").onclick = $("#help").onclick = () =>
  modal(
    "How Tracewell works",
    "<p>" +
      (sample
        ? "Sample mode uses fictional companies and simulated verdicts. Run now checks the same local inputs."
        : "Add a company and its public website to the first two columns of the Sheet. Select Run now or wait for the hourly scan.") +
      "</p><h3>How fit is judged</h3><p>Fit means there is evidence of a recurring task and a reason to investigate automation. Open a company to review its sources and follow-up question.</p><h3>Privacy</h3><p>Live scans use Cloudflare for public browsing and Gemini to assess excerpts. Results are stored in PostgreSQL and the Sheet until removed by the operator. Avoid personal information. A reviewer code stays in this tab’s session. There are no analytics cookies. Contact the person who shared the workspace for deletion or access requests.</p>",
  );
$("#account").onclick = () => {
  modal(
    "Workspace",
    "<p>" +
      (sample
        ? "Local sample workspace. No live services are connected."
        : "Private reviewer workspace.") +
      "</p>" +
      (ready && !sample ? '<br><button id="logout">Sign out</button>' : ""),
  );
  if ($("#logout"))
    $("#logout").onclick = () => {
      sessionStorage.removeItem("review");
      location.reload();
    };
};
async function init() {
  draw();
  try {
    sample = (await api("/health")).mode === "demo";
    $("#mode").textContent = sample ? "Sample data" : "Live workspace";
    $("#mode").classList.toggle("green", !sample);
    await update();
  } catch {
    notice("Reconnecting to workspace…");
    setTimeout(init, 5000);
  }
}
init();
