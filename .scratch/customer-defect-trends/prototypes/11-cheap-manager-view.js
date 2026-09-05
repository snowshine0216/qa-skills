/* PROTOTYPE — throwaway. Question: what does the locked manager page look like at cheap fidelity?
   Intended reading: majority labeled (unlabeled < 50% per overlay). Volume uses the 2026-09-04 census.
   Overlay ranks, lead time, and per-bucket Regression counts are invented. Click-through keys are
   synthetic (BCFR-S001 …). No customer names. No ServiceNow ids. */

const N = 936;
const OPEN = 89;
const SURFACE_LABELED = 702;
const CAP_LABELED = 655;
const RCA_LABELED = 608;

const CALENDAR = [
  { name: "23.03 (11.3.9)", n: 2, open: 0, esc: 0, reg: 0, med: 90, p75: 120 },
  { name: "23.12 (11.3.12)", n: 10, open: 0, esc: 0, reg: 1, med: 75, p75: 110 },
  { name: "24.03", n: 2, open: 0, esc: 0, reg: 0, med: 80, p75: 100 },
  { name: "24.06", n: 3, open: 0, esc: 0, reg: 0, med: 70, p75: 95 },
  { name: "24.12", n: 6, open: 0, esc: 0, reg: 1, med: 55, p75: 82 },
  { name: "25.02", n: 1, open: 1, esc: 0, reg: 0, med: null, p75: null },
  { name: "25.03", n: 16, open: 0, esc: 1, reg: 1, med: 48, p75: 71 },
  { name: "25.04", n: 4, open: 0, esc: 0, reg: 0, med: 44, p75: 60 },
  { name: "25.05", n: 8, open: 0, esc: 0, reg: 0, med: 40, p75: 58 },
  { name: "25.06", n: 27, open: 0, esc: 1, reg: 2, med: 38, p75: 55 },
  { name: "25.06.01", n: 1, open: 0, esc: 0, reg: 0, med: 22, p75: 22 },
  { name: "25.07", n: 25, open: 0, esc: 1, reg: 3, med: 36, p75: 52 },
  { name: "25.08", n: 20, open: 0, esc: 1, reg: 2, med: 34, p75: 50 },
  { name: "25.09", n: 32, open: 0, esc: 2, reg: 3, med: 33, p75: 49 },
  { name: "25.10", n: 17, open: 0, esc: 1, reg: 2, med: 31, p75: 47 },
  { name: "25.11", n: 16, open: 0, esc: 1, reg: 2, med: 30, p75: 46 },
  { name: "25.12", n: 36, open: 1, esc: 3, reg: 4, med: 29, p75: 44 },
  { name: "25.12.01", n: 1, open: 0, esc: 0, reg: 0, med: 18, p75: 18 },
  { name: "26.01", n: 26, open: 0, esc: 1, reg: 3, med: 28, p75: 42 },
  { name: "26.02", n: 27, open: 0, esc: 1, reg: 3, med: 27, p75: 41 },
  { name: "26.03", n: 25, open: 0, esc: 1, reg: 3, med: 26, p75: 40 },
  { name: "26.04", n: 35, open: 2, esc: 3, reg: 4, med: 25, p75: 39 },
  { name: "26.05", n: 21, open: 1, esc: 2, reg: 2, med: 24, p75: 38 },
  { name: "26.06", n: 29, open: 2, esc: 2, reg: 3, med: 22, p75: 36 },
  { name: "26.07", n: 43, open: 3, esc: 5, reg: 6, med: 20, p75: 34 },
  { name: "26.08", n: 30, open: 4, esc: 4, reg: 4, med: 18, p75: 31 },
  { name: "26.09", n: 37, open: 8, esc: 6, reg: 5, med: 14, p75: 28 },
  { name: "26.10", n: 16, open: 6, esc: 2, reg: 2, med: 12, p75: 22 },
  { name: "26.12", n: 5, open: 4, esc: 0, reg: 0, med: 9, p75: 9 },
];

const STANDING = [
  { name: "Never", n: 242, open: 11, esc: 36, reg: 16, med: 62, p75: 140 },
  { name: "Urgent Research", n: 99, open: 18, esc: 23, reg: 8, med: 45, p75: 90 },
  { name: "Unscheduled", n: 31, open: 23, esc: 8, reg: 4, med: 11, p75: 24 },
  { name: "Patch", n: 19, open: 2, esc: 3, reg: 2, med: 19, p75: 35 },
  { name: "Roadmap", n: 10, open: 1, esc: 2, reg: 1, med: 50, p75: 80 },
  { name: "27-H1", n: 2, open: 2, esc: 1, reg: 0, med: null, p75: null },
  { name: "(empty)", n: 12, open: 0, esc: 1, reg: 0, med: 28, p75: 55 },
];

const SURFACES = [
  ["Library-Dashboard", 154, 28, 22],
  ["Library-Report", 126, 22, 18],
  ["Workstation-Dashboard-Editor", 98, 16, 12],
  ["Workstation-Dashboard-Metric-Editor", 84, 14, 12],
  ["Library-Document", 63, 8, 6],
  ["BIWeb-Report", 56, 10, 8],
  ["Workstation-Dashboard", 49, 6, 6],
  ["iOS-Dashboard", 42, 8, 6],
  ["Android-Dashboard", 35, 6, 4],
  ["Workstation-Report", 35, 4, 4],
  ["Library-Prompt", 28, 6, 6],
  ["iOS-Report", 21, 4, 4],
  ["Android-Report", 21, 4, 3],
  ["Workstation-Document", 14, 0, 0],
  ["Library-LibraryHome", 7, 0, 0],
  ["IntelligenceServer-Cube", 7, 4, 3],
];

const CAPS = [
  ["export", 126, 22, 16],
  ["advanced-sort", 94, 16, 12],
  ["prompt", 86, 14, 10],
  ["filter", 78, 10, 10],
  ["transaction", 64, 14, 8],
  ["dossier-filter", 56, 8, 6],
  ["formatting", 48, 8, 4],
  ["metric-editor", 48, 10, 6],
  ["subscription", 40, 4, 4],
  ["login", 32, 8, 4],
  ["derived-metric", 32, 4, 4],
  ["incremental-refresh", 24, 4, 4],
  ["hyperlink", 24, 4, 0],
  ["custom-visualization", 16, 4, 4],
  ["auto-style", 16, 0, 0],
  ["bookmark", 8, 0, 0],
];

const ESC_REG = {
  Never: 4,
  "Urgent Research": 2,
  Unscheduled: 1,
  "26.07": 1,
  "26.09": 1,
  "26.08": 1,
  "26.04": 1,
  "25.12": 1,
  "25.07": 1,
  "26.02": 1,
  "26.01": 1,
};

const RCA = [
  ["missed-test", 168, 32, 24],
  ["no-test", 122, 18, 16],
  ["spec-gap", 98, 14, 12],
  ["environment-bound", 76, 16, 10],
  ["process-gap", 58, 8, 6],
  ["unsupported", 48, 7, 6],
  ["upgrade-path", 38, 5, 5],
];

const GISTS = {
  "missed-test": "Existing Library dashboard export coverage missed custom number format on a derived metric.",
  "no-test": "Workstation metric-editor aggregation had no coverage.",
  "spec-gap": "Prompt locale decimal behavior is unspecified, so no correct oracle existed.",
  "environment-bound": "Failure depends on a warehouse join shape that in-house cubes do not reproduce.",
  "unsupported": "PDF bursting of this document type is not in the product contract.",
  "upgrade-path": "25.12 to 26.01 metadata remap dropped a custom visualization; steady-state is fine.",
  "process-gap": "Ticket bounced between queues twice before a product owner saw it; a product test would not have helped.",
};

const ISSUES = buildIssues();

const state = {
  split: "escalated",
  leadMark: "range",
  moreSurfaces: false,
  moreCaps: false,
  view: "page",
  click: null,
  key: null,
};

assertCensus();

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    document.body.addEventListener("click", onClick);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeDrawer();
    });
    render();
  });
} else {
  console.log("census ok", ISSUES.length);
}

function buildIssues() {
  let n = 1;
  const rows = [];
  const add = (partial) => {
    const project = partial.project || "BCFR";
    const rca = partial.rca || "";
    rows.push({
      key: `${project}-S${String(n).padStart(3, "0")}`,
      project,
      release: "Never",
      escalated: false,
      regression: false,
      open: false,
      resolution: "Done",
      surfaces: [],
      capabilities: [],
      rca,
      gist: rca ? GISTS[rca] : "",
      issueCategory: "Functionality",
      hasServiceNowCase: true,
      created: "2026-03-01",
      firstToDone: "2026-04-01",
      leadDays: 31,
      ...partial,
    });
    n += 1;
  };

  add({ release: "26.07", escalated: true, regression: true, surfaces: ["Library-Dashboard"], capabilities: ["export", "derived-metric"], rca: "missed-test", leadDays: 19, created: "2026-06-02", firstToDone: "2026-06-21" });
  add({ release: "26.07", escalated: true, surfaces: ["Library-Dashboard", "Library-Report"], capabilities: ["export"], rca: "missed-test", project: "BCDA" });
  add({ release: "26.07", regression: true, surfaces: ["Library-Dashboard"], capabilities: ["formatting"], rca: "no-test", project: "BCED" });
  add({ release: "26.09", escalated: true, open: true, resolution: "", surfaces: ["Library-Prompt"], capabilities: ["prompt"], rca: "spec-gap", firstToDone: "", leadDays: null, created: "2026-08-12" });
  add({ release: "26.09", surfaces: ["iOS-Dashboard"], capabilities: ["filter"], rca: "environment-bound", project: "BCVE" });
  add({ release: "26.08", escalated: true, regression: true, surfaces: ["Workstation-Dashboard-Editor"], capabilities: ["advanced-sort"], rca: "missed-test", project: "BCIN" });
  add({ release: "26.08", surfaces: ["Workstation-Dashboard-Metric-Editor"], capabilities: ["metric-editor"], rca: "no-test" });
  add({ release: "26.04", escalated: true, surfaces: ["BIWeb-Report"], capabilities: ["export"], rca: "process-gap" });
  add({ release: "25.12", regression: true, surfaces: ["Library-Document"], capabilities: ["subscription"], rca: "unsupported" });
  add({ release: "25.06", surfaces: ["Library-Report"], capabilities: ["advanced-sort"], rca: "missed-test" });
  add({ release: "25.06.01", surfaces: ["Library-Report"], capabilities: ["filter"], rca: "missed-test", leadDays: 22 });
  add({ release: "25.12.01", surfaces: ["Workstation-Document"], capabilities: ["hyperlink"], rca: "no-test", leadDays: 18 });
  add({ release: "23.12 (11.3.12)", regression: true, surfaces: ["Library-LibraryHome"], capabilities: ["login"], rca: "upgrade-path" });
  add({ release: "26.10", open: true, resolution: "", surfaces: ["Android-Dashboard"], capabilities: ["login"], firstToDone: "", leadDays: null });
  add({ release: "26.12", open: true, resolution: "", surfaces: ["Library-Dashboard"], capabilities: ["bookmark"], firstToDone: "", leadDays: null });
  add({ release: "25.02", open: true, resolution: "", surfaces: ["Workstation-Report"], firstToDone: "", leadDays: null });
  add({ release: "Never", escalated: true, regression: true, surfaces: ["IntelligenceServer-Cube"], capabilities: ["incremental-refresh"], rca: "environment-bound", project: "BCDA", leadDays: 71 });
  add({ release: "Never", escalated: true, surfaces: ["Library-Dashboard"], capabilities: ["export"], rca: "missed-test", leadDays: 88 });
  add({ release: "Never", surfaces: ["Library-Report"], capabilities: ["filter"], rca: "no-test", leadDays: 54 });
  add({ release: "Never", open: true, resolution: "", surfaces: ["Workstation-Dashboard"], capabilities: ["dossier-filter"], firstToDone: "", leadDays: null });
  add({ release: "Urgent Research", escalated: true, surfaces: ["Workstation-Dashboard-Editor"], capabilities: ["transaction"], rca: "spec-gap", project: "BCED" });
  add({ release: "Urgent Research", regression: true, surfaces: ["iOS-Report"], capabilities: ["prompt"], rca: "no-test", project: "BCVE" });
  add({ release: "Urgent Research", open: true, resolution: "", surfaces: ["Android-Report"], capabilities: ["prompt"], firstToDone: "", leadDays: null });
  add({ release: "Unscheduled", escalated: true, open: true, resolution: "", surfaces: ["Library-Prompt"], capabilities: ["prompt"], rca: "spec-gap", firstToDone: "", leadDays: null });
  add({ release: "Unscheduled", regression: true, open: true, resolution: "", surfaces: ["Library-Document"], capabilities: ["transaction"], firstToDone: "", leadDays: null, project: "BCIN" });
  add({ release: "Unscheduled", surfaces: ["BIWeb-Report"], capabilities: ["export"], rca: "missed-test", open: false, leadDays: 9 });
  add({ release: "Patch", escalated: true, regression: true, surfaces: ["Workstation-Dashboard-Metric-Editor"], capabilities: ["metric-editor", "derived-metric"], rca: "missed-test" });
  add({ release: "Roadmap", escalated: true, surfaces: ["Library-Dashboard"], capabilities: ["custom-visualization"], rca: "unsupported" });
  add({ release: "27-H1", escalated: true, open: true, resolution: "", surfaces: ["Workstation-Dashboard-Editor"], capabilities: ["advanced-sort"], firstToDone: "", leadDays: null });
  add({ release: "27-H1", open: true, resolution: "", surfaces: ["iOS-Dashboard"], capabilities: ["filter"], firstToDone: "", leadDays: null, project: "BCVE" });
  add({ release: "(empty)", escalated: true, surfaces: ["Library-Report"], capabilities: ["formatting"], rca: "process-gap" });
  add({ release: "(empty)", surfaces: ["Workstation-Dashboard"], capabilities: ["auto-style"], rca: "no-test" });
  add({ release: "26.01", regression: true, surfaces: ["Library-Dashboard"], capabilities: ["dossier-filter"], rca: "upgrade-path" });
  add({ release: "26.03", escalated: true, surfaces: ["Android-Dashboard"], capabilities: ["subscription"], rca: "environment-bound" });
  add({ release: "25.09", surfaces: ["Library-Document"], capabilities: ["hyperlink"], rca: "process-gap" });
  add({ release: "26.05", regression: true, surfaces: ["Workstation-Report"], capabilities: ["advanced-sort"], rca: "missed-test" });
  add({ release: "26.06", escalated: true, open: true, resolution: "", surfaces: ["Library-Prompt"], capabilities: ["prompt"], rca: "spec-gap", firstToDone: "", leadDays: null });
  add({ release: "24.12", surfaces: ["BIWeb-Report"], capabilities: ["export"] });
  add({ release: "Never" });
  add({ release: "26.07", project: "BCDA" });
  add({ release: "Urgent Research", open: true, resolution: "", firstToDone: "", leadDays: null, hasServiceNowCase: false, issueCategory: "Performance" });
  add({ release: "25.07", surfaces: ["Workstation-Dashboard-Editor"], capabilities: ["transaction"], rca: "no-test", issueCategory: "Stability" });
  add({ release: "26.02", regression: true, surfaces: ["Library-Dashboard"], capabilities: ["filter", "advanced-sort"], rca: "missed-test" });
  add({ release: "25.11", escalated: true, surfaces: ["iOS-Dashboard", "Android-Dashboard"], capabilities: ["login"], rca: "environment-bound", project: "BCVE" });
  add({ release: "26.04", surfaces: ["Library-Report"], capabilities: ["export"], rca: "unsupported", hasServiceNowCase: false });
  return rows;
}

function assertCensus() {
  const all = CALENDAR.concat(STANDING);
  const sum = (key) => all.reduce((acc, row) => acc + row[key], 0);
  if (sum("n") !== 936) throw new Error(`volume ${sum("n")}`);
  if (sum("open") !== 89) throw new Error(`open ${sum("open")}`);
  if (sum("esc") !== 112) throw new Error(`esc ${sum("esc")}`);
  if (sum("reg") !== 87) throw new Error(`reg ${sum("reg")}`);
  const surfaceBars = SURFACES.reduce((acc, row) => acc + row[1], 0);
  const capBars = CAPS.reduce((acc, row) => acc + row[1], 0);
  const rcaBars = RCA.reduce((acc, row) => acc + row[1], 0);
  if (SURFACE_LABELED * 2 <= N) throw new Error("surface unlabeled >= 50%");
  if (CAP_LABELED * 2 <= N) throw new Error("cap unlabeled >= 50%");
  if (RCA_LABELED * 2 <= N) throw new Error("rca unlabeled >= 50%");
  if (surfaceBars !== 840) throw new Error(`surface bars ${surfaceBars}`);
  if (capBars !== 792) throw new Error(`cap bars ${capBars}`);
  if (rcaBars !== 608) throw new Error(`rca ${rcaBars}`);
  if (surfaceBars < SURFACE_LABELED) throw new Error("surface bars < labeled");
  if (capBars < CAP_LABELED) throw new Error("cap bars < labeled");
  const escReg = all.reduce((acc, row) => acc + (ESC_REG[row.name] || 0), 0);
  if (escReg !== 15) throw new Error(`escReg ${escReg}`);
  all.forEach((row) => {
    const hit = ESC_REG[row.name] || 0;
    if (hit > row.reg || hit > row.esc) throw new Error(`escReg ${row.name}`);
  });
}

function pct(part, whole) {
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function sideLabel() {
  return state.split === "escalated"
    ? { yes: "Escalated", not: "not Escalated", shortYes: "Esc", shortNot: "not", yesClass: "yes", notClass: "not" }
    : { yes: "Regression", not: "not Regression", shortYes: "Reg", shortNot: "not", yesClass: "yes", notClass: "not" };
}

function tokenSides(row) {
  const total = row[1];
  const yes = state.split === "escalated" ? row[2] : row[3];
  return { total, yes, not: total - yes };
}

function releaseSides(row) {
  const yes = state.split === "escalated" ? row.esc : row.reg;
  return { total: row.n, yes, not: row.n - yes };
}

function maxWidth(values) {
  return Math.max(1, ...values);
}

function barStyle(value, max) {
  const pctValue = Math.max(value === 0 ? 0 : 2, (value / max) * 100);
  return `width:${pctValue}%;`;
}

function onClick(event) {
  const node = event.target.closest("[data-act]");
  if (!node) return;
  const act = JSON.parse(node.getAttribute("data-act"));
  if (act.do === "split") {
    state.split = act.value;
    render();
    return;
  }
  if (act.do === "leadMark") {
    state.leadMark = act.value;
    render();
    return;
  }
  if (act.do === "more") {
    state[act.key] = !state[act.key];
    render();
    return;
  }
  if (act.do === "close") {
    closeDrawer();
    return;
  }
  if (act.do === "back") {
    state.view = "list";
    state.key = null;
    render();
    return;
  }
  if (act.do === "detail") {
    state.view = "detail";
    state.key = act.key;
    render();
    return;
  }
  if (act.do === "click") {
    state.view = "list";
    state.click = act.click;
    state.key = null;
    render();
  }
}

function closeDrawer() {
  state.view = "page";
  state.click = null;
  state.key = null;
  render();
}

function render() {
  renderStrip();
  renderControls();
  renderRanking("surfaces", "Delivery surface", SURFACES, SURFACE_LABELED, "moreSurfaces", "surface");
  renderRanking("capabilities", "Capability", CAPS, CAP_LABELED, "moreCaps", "capability");
  renderRelease("calendar", "Calendar-shaped Defect Release", CALENDAR, "chronological (oldest → newest). Volume is bar height, not sort.");
  renderRelease("standing", "Standing Defect Release", STANDING, "Volume-descending; Never first; empty last. Lead time and Regression do not re-sort this axis.");
  renderRca();
  renderDrawer();
}

function renderStrip() {
  const el = document.getElementById("strip");
  el.innerHTML = `
    <article><h2>Population</h2><p>${N}</p><small>full corpus · not clickable</small></article>
    <article><h2>Still open</h2><p>${OPEN}</p><small>not a Fix lead time point</small></article>
    <article><h2>Delivery surface unlabeled</h2><p>${pct(N - SURFACE_LABELED, N)}</p><small>${SURFACE_LABELED} labeled · intended reading</small></article>
    <article><h2>Capability unlabeled</h2><p>${pct(N - CAP_LABELED, N)}</p><small>${CAP_LABELED} labeled · intended reading</small></article>
    <article><h2>RCA class unlabeled</h2><p>${pct(N - RCA_LABELED, N)}</p><small>${RCA_LABELED} labeled · intended reading</small></article>
  `;
}

function renderControls() {
  const split = document.getElementById("split");
  const lead = document.getElementById("lead-mark");
  const labels = sideLabel();
  split.innerHTML = `
    <h2>Split (one at a time)</h2>
    <div class="seg" role="group" aria-label="Chart split">
      ${segButton("split", "escalated", "Escalated vs not")}
      ${segButton("split", "regression", "Regression vs not")}
    </div>
    <p class="legend">
      <span><i class="swatch ${labels.yesClass}"></i>${labels.yes}</span>
      <span><i class="swatch ${labels.notClass}"></i>${labels.not}</span>
      Default is Escalated. Strip does not recompute. Not a 2×2. Not a filter.
    </p>
  `;
  lead.innerHTML = `
    <h2>Prototype only — Fix lead time mark</h2>
    <div class="seg" role="group" aria-label="Lead time mark">
      ${segButton("leadMark", "range", "Range + median tick")}
      ${segButton("leadMark", "dual", "Dual bars")}
      ${segButton("leadMark", "numbers", "Numbers")}
    </div>
  `;
}

function segButton(kind, value, label) {
  const current = kind === "split" ? state.split : state.leadMark;
  return `<button type="button" aria-pressed="${current === value}" data-act='${JSON.stringify({ do: kind, value })}'>${label}</button>`;
}

function renderRanking(id, title, rows, labeled, moreKey, kind) {
  const shown = state[moreKey] ? rows : rows.slice(0, 15);
  const hidden = rows.length - shown.length;
  const sides = shown.map(tokenSides);
  const max = maxWidth(sides.flatMap((s) => [s.yes, s.not]));
  const labels = sideLabel();
  const barSum = rows.reduce((acc, row) => acc + row[1], 0);
  const el = document.getElementById(id);
  el.innerHTML = `
    <h2>${title} ranking</h2>
    <p class="caption">Volume-rank tokens that appear at least once. Unlabeled is a rate in the strip, not a bar.
      Multi-label: bar totals ${barSum} from ${labeled} labeled tickets (may exceed ticket count).
      0 labeled would be an empty chart, not a fake Unknown bar. Click a grouped bar for that split side.</p>
    ${shown.map((row, i) => rankingRow(kind, row[0], sides[i], max, labels)).join("")}
    ${hidden > 0 ? `<button class="more" type="button" data-act='${JSON.stringify({ do: "more", key: moreKey })}'>${hidden} more</button>` : ""}
    ${state[moreKey] && rows.length > 15 ? `<button class="more" type="button" data-act='${JSON.stringify({ do: "more", key: moreKey })}'>Show top 15</button>` : ""}
  `;
}

function rankingRow(kind, name, sides, max, labels) {
  return `
    <div class="row">
      <div class="name" title="${name}">${name}</div>
      <div class="pair">
        ${barline(labels.shortYes, labels.yesClass, sides.yes, max, { kind, token: name, side: "yes" })}
        ${barline(labels.shortNot, labels.notClass, sides.not, max, { kind, token: name, side: "not" })}
      </div>
      <div class="n">${sides.total}</div>
    </div>`;
}

function barline(label, cls, value, max, click) {
  return `
    <div class="barline">
      <span class="k">${label}</span>
      <button class="bar ${cls}" type="button" style="${barStyle(value, max)}" title="${label} ${value}" data-act='${JSON.stringify({ do: "click", click })}'></button>
    </div>`;
}

function renderRelease(id, title, rows, axis) {
  const el = document.getElementById(id);
  el.innerHTML = `
    <h2>${title}</h2>
    <p class="caption">${axis} Exact current Defect Release name. Unscheduled ≠ empty. Chart window = corpus.
      Volume does not stack open vs Done. Lead time: Done only, every resolution, waiting not subtracted, median + p75.
      Dedicated Regression: bar = Yes count; rate = Yes / bucket volume (open+Done); split on this chart is Escalated only.</p>
    <div class="release-grid">
      ${volumeChart(rows, id)}
      ${leadChart(rows, id)}
      ${regChart(rows, id)}
    </div>
  `;
}

function volumeChart(rows, series) {
  const labels = sideLabel();
  const sides = rows.map(releaseSides);
  const max = maxWidth(sides.flatMap((s) => [s.yes, s.not]));
  return `
    <div>
      <h3 class="subh">Volume</h3>
      ${rows.map((row, i) => `
        <div class="row">
          <div class="name" title="${row.name}">${row.name}</div>
          <div class="pair">
            ${barline(labels.shortYes, labels.yesClass, sides[i].yes, max, { kind: "volume", token: row.name, series, side: "yes" })}
            ${barline(labels.shortNot, labels.notClass, sides[i].not, max, { kind: "volume", token: row.name, series, side: "not" })}
          </div>
          <div class="n">${row.n}</div>
        </div>`).join("")}
    </div>`;
}

function leadChart(rows, series) {
  const labels = sideLabel();
  const max = maxWidth(rows.map((row) => row.p75 || 0));
  return `
    <div>
      <h3 class="subh">Fix lead time (median + p75, days)</h3>
      ${rows.map((row) => leadRow(row, series, labels, max)).join("")}
    </div>`;
}

function leadRow(row, series, labels, max) {
  const done = row.n - row.open;
  if (done === 0) {
    return `
      <div class="row">
        <div class="name">${row.name}</div>
        <div class="gap">n=0 Done</div>
        <div class="n">—</div>
      </div>`;
  }
  const yesMed = Math.max(1, Math.round(row.med * 0.82));
  const yesP75 = Math.max(yesMed, Math.round(row.p75 * 0.88));
  const notMed = row.med;
  const notP75 = row.p75;
  return `
    <div class="row">
      <div class="name">${row.name}</div>
      <div class="tracks">
        ${leadMark(labels.shortYes, labels.yesClass, yesMed, yesP75, max, { kind: "lead", token: row.name, series, side: "yes" })}
        ${leadMark(labels.shortNot, labels.notClass, notMed, notP75, max, { kind: "lead", token: row.name, series, side: "not" })}
      </div>
      <div class="n">${row.med} / ${row.p75}</div>
    </div>`;
}

function leadMark(label, cls, med, p75, max, click) {
  const act = JSON.stringify({ do: "click", click });
  if (state.leadMark === "numbers") {
    return `<div class="barline"><span class="k">${label}</span><button type="button" class="range ${cls}" data-act='${act}'>${med}d / ${p75}d</button></div>`;
  }
  if (state.leadMark === "dual") {
    return `
      <div class="barline">
        <span class="k">${label}</span>
        <div>
          <button class="bar ${cls}" type="button" style="${barStyle(med, max)}" data-act='${act}' title="median ${med}d"></button>
          <button class="bar ${cls}" type="button" style="${barStyle(p75, max)};opacity:.45;margin-top:2px" data-act='${act}' title="p75 ${p75}d"></button>
        </div>
      </div>`;
  }
  return `
    <div class="barline">
      <span class="k">${label}</span>
      <button class="range ${cls}" type="button" data-act='${act}' title="${label} median ${med}d · p75 ${p75}d">
        <span class="p75" style="width:${(p75 / max) * 100}%"></span>
        <span class="med" style="left:${(med / max) * 100}%"></span>
      </button>
    </div>`;
}

function regChart(rows, series) {
  const max = maxWidth(rows.map((row) => row.reg));
  return `
    <div>
      <h3 class="subh">Regression (Yes count + rate) — Escalated split only</h3>
      ${rows.map((row) => {
        const escYes = ESC_REG[row.name] || 0;
        const notYes = row.reg - escYes;
        const rate = pct(row.reg, row.n);
        return `
          <div class="row">
            <div class="name">${row.name}</div>
            <div class="pair">
              ${barline("Esc", "yes", escYes, max, { kind: "regression", token: row.name, series, side: "yes" })}
              ${barline("not", "not", notYes, max, { kind: "regression", token: row.name, series, side: "not" })}
            </div>
            <div class="n">${row.reg} · ${rate}</div>
          </div>`;
      }).join("")}
    </div>`;
}

function renderRca() {
  const labels = sideLabel();
  const el = document.getElementById("rca");
  el.innerHTML = `
    <h2>RCA class mix</h2>
    <p class="caption">All seven closed members, sorted by labeled count. Unknown is a rate beside the table, not a row. No gist column.
      Split is two count columns, not a filter. Click a count for that class × split side.</p>
    <p class="unknown-rate">RCA class unlabeled ${pct(N - RCA_LABELED, N)} (${RCA_LABELED} labeled of ${N}).</p>
    <table class="mix">
      <thead>
        <tr>
          <th>RCA class</th>
          <th class="num">${labels.yes}</th>
          <th class="num">${labels.not}</th>
          <th class="num">Labeled</th>
        </tr>
      </thead>
      <tbody>
        ${RCA.map((row) => {
          const yes = state.split === "escalated" ? row[2] : row[3];
          const total = row[1];
          return `<tr>
            <td><button class="linkish" type="button" data-act='${JSON.stringify({ do: "click", click: { kind: "rca", token: row[0], side: "all" } })}'>${row[0]}</button></td>
            <td class="num"><button class="linkish" type="button" data-act='${JSON.stringify({ do: "click", click: { kind: "rca", token: row[0], side: "yes" } })}'>${yes}</button></td>
            <td class="num"><button class="linkish" type="button" data-act='${JSON.stringify({ do: "click", click: { kind: "rca", token: row[0], side: "not" } })}'>${total - yes}</button></td>
            <td class="num">${total}</td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

function membership(click) {
  const splitYes = (issue) => (state.split === "escalated" ? issue.escalated : issue.regression);
  const sideOk = (issue) => {
    if (click.side === "all") return true;
    if (click.kind === "regression") return click.side === "yes" ? issue.escalated : !issue.escalated;
    return click.side === "yes" ? splitYes(issue) : !splitYes(issue);
  };
  return ISSUES.filter((issue) => {
    if (!sideOk(issue)) return false;
    if (click.kind === "surface") return issue.surfaces.includes(click.token);
    if (click.kind === "capability") return issue.capabilities.includes(click.token);
    if (click.kind === "volume") return issue.release === click.token;
    if (click.kind === "lead") return issue.release === click.token && !issue.open;
    if (click.kind === "regression") return issue.release === click.token && issue.regression;
    if (click.kind === "rca") return issue.rca === click.token;
    return false;
  });
}

function clickCaption(click) {
  const side = click.side === "all" ? "both split sides" : `${sideLabel()[click.side === "yes" ? "yes" : "not"]}`;
  const kind = {
    surface: `Delivery surface ${click.token}`,
    capability: `Capability ${click.token}`,
    volume: `Volume · ${click.token}`,
    lead: `Fix lead time · ${click.token} (Done only)`,
    regression: `Regression Yes · ${click.token} (Escalated split)`,
    rca: `RCA class ${click.token}`,
  }[click.kind];
  return `${kind} · ${click.kind === "regression" ? (click.side === "yes" ? "Escalated" : "not Escalated") : side}`;
}

function renderDrawer() {
  const root = document.getElementById("drawer");
  if (state.view === "page") {
    root.hidden = true;
    root.innerHTML = "";
    return;
  }
  root.hidden = false;
  if (state.view === "detail") {
    root.innerHTML = `<div class="drawer">${detailHtml()}</div>`;
    return;
  }
  const rows = membership(state.click);
  root.innerHTML = `<div class="drawer">${listHtml(rows)}</div>`;
}

function listHtml(rows) {
  return `
    <button class="close" type="button" data-act='{"do":"close"}'>Close</button>
    <h2>Bucket list</h2>
    <p class="meta">${clickCaption(state.click)}. Prototype slice: ${rows.length} synthetic keys (live lists the statistic population).
      No gist, names, hasServiceNowCase, Issue Category, or summary on this list.</p>
    <table>
      <thead>
        <tr>
          <th>Key</th><th>Defect Release</th><th>Escalated</th><th>Regression</th>
          <th>RCA class</th><th>Delivery surface</th><th>Capability</th><th>Done vs open</th>
        </tr>
      </thead>
      <tbody>
        ${rows.length === 0 ? `<tr><td colspan="8">Prototype slice has no keys for this mark.</td></tr>` : rows.map((issue) => `
          <tr>
            <td><button class="key" type="button" data-act='${JSON.stringify({ do: "detail", key: issue.key })}'>${issue.key}</button></td>
            <td>${issue.release}</td>
            <td>${issue.escalated ? "Yes" : "—"}</td>
            <td>${issue.regression ? "Yes" : "—"}</td>
            <td>${issue.rca || "—"}</td>
            <td>${issue.surfaces.join(", ") || "—"}</td>
            <td>${issue.capabilities.join(", ") || "—"}</td>
            <td>${issue.open ? "open" : "Done"}</td>
          </tr>`).join("")}
      </tbody>
    </table>
  `;
}

function detailHtml() {
  const issue = ISSUES.find((row) => row.key === state.key);
  if (!issue) return `<button class="close" type="button" data-act='{"do":"close"}'>Close</button><p>Missing key.</p>`;
  const gist = issue.rca
    ? `<div class="gist">${issue.gist}</div>`
    : `<p class="note">No RCA gist (class is Unknown).</p>`;
  return `
    <button class="back" type="button" data-act='{"do":"back"}'>Back to bucket list</button>
    <button class="close" type="button" data-act='{"do":"close"}'>Close</button>
    <h2>${issue.key}</h2>
    <p class="meta">Issue detail. Gist and names live only here. This prototype stores no customer names and no ServiceNow ids.</p>
    ${gist}
    <dl class="detail">
      <dt>Affected Customers</dt>
      <dd>Prototype: live page reads Jira at view time (ids stripped). This file has no names.</dd>
      <dt>hasServiceNowCase</dt>
      <dd>${issue.hasServiceNowCase ? "yes" : "no"}</dd>
      <dt>Issue Category</dt>
      <dd>${issue.issueCategory || "—"}</dd>
      <dt>Project</dt>
      <dd>${issue.project}</dd>
      <dt>Status / resolution</dt>
      <dd>${issue.open ? "open / —" : `Done / ${issue.resolution}`}</dd>
      <dt>Defect Release</dt>
      <dd>${issue.release}</dd>
      <dt>Escalated</dt>
      <dd>${issue.escalated ? "Yes" : "—"}</dd>
      <dt>Regression</dt>
      <dd>${issue.regression ? "Yes" : "—"}</dd>
      <dt>Delivery surface</dt>
      <dd>${issue.surfaces.join(", ") || "— (Unknown)"}</dd>
      <dt>Capability</dt>
      <dd>${issue.capabilities.join(", ") || "— (Unknown)"}</dd>
      <dt>RCA class</dt>
      <dd>${issue.rca || "— (Unknown)"}</dd>
      <dt>created</dt>
      <dd>${issue.created}</dd>
      <dt>first-to-Done</dt>
      <dd>${issue.firstToDone || "—"}</dd>
      <dt>Fix lead time</dt>
      <dd>${issue.open ? "open — excluded" : `${issue.leadDays} days (derived, not stored on the Trends record)`}</dd>
      <dt>Jira link</dt>
      <dd><span class="note">prototype — no live navigation</span></dd>
    </dl>
  `;
}
