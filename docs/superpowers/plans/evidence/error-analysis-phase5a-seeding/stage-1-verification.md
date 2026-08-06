# Stage 1 verification — Bounded dashboard and openable artifacts

Plan: `docs/superpowers/plans/2026-08-06-error-analysis-dashboard-phase5a-seeding.md`
Design: `docs/superpowers/specs/2026-08-06-error-analysis-dashboard-phase5a-seeding-design.md`
Branch: `codex/error-analysis-phase5a-seeding-s1`
Base: `07f923763afad8f88ac7dcf214b6f8245d328e00`
Driving runs: `20260804T121337Z-20db7926`, `20260804T150842Z-d00df121`

## Automated checks (blocking) — fix wave

| # | Check | Command | Result | Log |
|---|---|---|---|---|
| S1-A1 | L0 DOM/CSS + served_* presentation | `npx vitest run tools/run-dashboard/tests/tableOverflow.test.mjs tools/run-dashboard/tests/artifactTable.test.mjs tools/run-dashboard/tests/artifactOpenPath.test.mjs` | **PASS** — 3 files, 33 tests | `.superpowers/sdd/s1-a1-fix.log` |
| S1-A2 | Real browser geometry (incl. mobile word-level headers) | `npx playwright test tools/run-dashboard/tests/tableOverflow.browser.test.mjs --workers=1` | **PASS** — 2 tests, 1440×900 and 390×844 | `.superpowers/sdd/s1-a2-fix.log` |
| S1-A3 | Raw serving, confinement, served_* on `/api/run` | `npx vitest run tools/run-dashboard/tests/server.test.mjs` | **PASS** — 106 tests | `.superpowers/sdd/s1-a3-fix.log` |
| S1-A4 | Dashboard regression | `npx vitest run tools/run-dashboard/tests/` | **PASS** — 15 files, 322 tests | `.superpowers/sdd/s1-a4-fix.log` |

All four checks exit 0. Logs are the full command output under `.superpowers/sdd/`.

## Eyeball evidence (human, recaptured in fix wave)

Driving-run data lives in the sibling primary checkout
(`/Users/xuyin/Documents/Repository/qa-skills`), which is what
`resolveMainRepoRoot()` resolves to for every worktree of this repository.
The Stage 1 dashboard under review was started from this worktree with
`node tools/run-dashboard/server.mjs --port 4319` (port `4317` was already
occupied). Both driving runs were used directly; no synthetic fixtures.

| # | What | Pass criterion | Result | Screenshot |
|---|---|---|---|---|
| S1-E1 | L0 desktop wrapping (`http://127.0.0.1:4319/`, 1440×900, filtered to BCIN-8194) | Feature→Gate all visible; BCIN-8194 skills wrap naturally; no document horizontal scroll | **PASS** — measured `document.documentElement.scrollWidth === clientWidth` (1440 === 1440). All 8 headers present (`Feature`, `Skills`, `Runs`, `Population`, `Status`, `Notes`, `Gate`). Row shows 5 skill badges wrapping inside the Skills column; Runs `45`, Population `8 / 45 admitted`, Status `43 finalized · 2 abandoned`, Notes `42 notes`, Gate `2 gate fail`. | `output/playwright/error-analysis-dashboard/stage-1/l0-desktop.png` |
| S1-E2 | L0 mobile boundary (390×844) | Document does not scroll sideways; only `.tbl-wrap` may scroll; headers word-legible; Skills content not clamped | **PASS** — `document` 390===390; `.tbl-wrap` scrollWidth 900 > clientWidth 350 (wrapper owns horizontal scroll). Every `th` has `overflow-wrap:normal` / `word-break:normal` and ≤2.5 content lines (no letter-stacking). Skill badges keep full text (`scrollWidth === clientWidth`, no ellipsis); long names wrap inside the badge. Viewport shows Feature+Skills first; remaining columns reachable by scrolling `.tbl-wrap`. | `output/playwright/error-analysis-dashboard/stage-1/l0-mobile.png` |
| S1-E3 | Credential-bearing spine — run `20260804T121337Z-20db7926`, open `coverage_spine.json` from Artifacts table | L3 shows HTTP 200 and visible JSON with served SHA | **PASS** — L3 shows identity path ending in `…/coverage_spine.json`, HTTP 200, JSON body with `"feature_key": "BCIN-8194"` / dimensions, footer `sha256 on disk` = `sha256 in report` = `9fbfb7f9b622dcd9a80fb769b65f5e6257e0f642e05d79da573928739cc811bf`, green `bytes match the report`. Raw GET returns 15,411 bytes with matching `x-artifact-sha256`. | `output/playwright/error-analysis-dashboard/stage-1/coverage-spine.png` |
| S1-E4 | Canonical rejected artifact — same run, click canonical `review_delta_BCIN-8194_phase5a_r1.md` | L3 shows rejected content, canonical identity, physical served path, HTTP 200 | **PASS** — L3 shows canonical identity path ending in `…/context/review_delta_BCIN-8194_phase5a_r1.md`, amber `served from …/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_133904Z`, HTTP 200, rendered Markdown (“Phase 5a Review Delta — BCIN-8194 — Round 1”, Blocking Findings table with `BF-DUP-01`). Footer `sha256 on disk` `4566d8af17fad53239537da7a8e684dc052992fe5418122c4675bb310b878fbf`; `sha256 in report` is `—` (ledger has no identity SHA for the relocated row); no `BYTES DIFFER` flag. | `output/playwright/error-analysis-dashboard/stage-1/rejected-review-deltas.png` |

Second driving run (`20260804T150842Z-d00df121`) verified via live API against the
same server (plan provisions one screenshot file per E3/E4 check):

- `coverage_spine.json` → HTTP 200, `x-artifact-sha256` /
  `served_sha256` = `698ea69b8c28d40e6944c2a2f08d97ed41d43ac77ecaac82dda3e03ffe1f6778`
- Canonical `review_delta_BCIN-8194_phase5a_r1.md` decorates
  `served_path` / `open_path` =
  `…/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_160841Z`
  with `served_sha256` =
  `ee085e8dcd33e49e32e51964d155508b2797d68ebe83fbb889dea95db35f0f36`;
  `view=rendered` returns HTTP 200, `kind: "markdown"`.

## Fix-wave code notes

- Decorated artifact rows now expose `{ identity_path, identity_sha256, open_path,
  served_path, served_sha256 }`; L3 prefers `servedPath` / `servedSha256`.
- Mobile L0: `table.l0-table th { overflow-wrap:normal; word-break:normal }` and
  `@media (max-width:600px) { table.l0-table { min-width:900px } }` so the wrapper
  scrolls while header words stay intact.
- `renderArtifacts` split below the 50-line dashboard function gate after
  `served_*` wiring grew the function to the limit.

## Coverage map (from the brief)

| Milestone claim | Proven by | Status |
|---|---|---|
| Every L0 column is bounded and naturally wrapped | S1-A1, S1-A2, S1-E1, S1-E2 | ✅ |
| `coverage_spine.json` opens with real bytes | S1-A3, S1-E3 | ✅ |
| Canonical rejected artifacts open relocated bytes | S1-A1, S1-A3, S1-E4 | ✅ |
| Annotation identity and served-byte provenance stay distinct | S1-A1, S1-E4 | ✅ |
