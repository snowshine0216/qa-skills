# Stage 1 verification — Bounded dashboard and openable artifacts

Plan: `docs/superpowers/plans/2026-08-06-error-analysis-dashboard-phase5a-seeding.md`
Design: `docs/superpowers/specs/2026-08-06-error-analysis-dashboard-phase5a-seeding-design.md`
Branch: `codex/error-analysis-phase5a-seeding-s1`
Base: `07f923763afad8f88ac7dcf214b6f8245d328e00`
Driving runs: `20260804T121337Z-20db7926`, `20260804T150842Z-d00df121`

## Automated checks (blocking)

| # | Check | Command | Result | Log |
|---|---|---|---|---|
| S1-A1 | L0 DOM/CSS contract | `npx vitest run tools/run-dashboard/tests/tableOverflow.test.mjs tools/run-dashboard/tests/artifactTable.test.mjs tools/run-dashboard/tests/artifactOpenPath.test.mjs` | **PASS** — 3 files, 31 tests | `.superpowers/sdd/s1-a1.log` |
| S1-A2 | Real browser geometry | `npx playwright test tools/run-dashboard/tests/tableOverflow.browser.test.mjs --workers=1` | **PASS** — 2 tests, 1440×900 and 390×844 | `.superpowers/sdd/s1-a2.log` |
| S1-A3 | Raw serving and confinement | `npx vitest run tools/run-dashboard/tests/server.test.mjs` | **PASS** — 104 tests | `.superpowers/sdd/s1-a3.log` |
| S1-A4 | Dashboard regression | `npx vitest run tools/run-dashboard/tests/` | **PASS** — 15 files, 320 tests | `.superpowers/sdd/s1-a4.log` |

All four checks exit 0 with no failing assertions. Logs are the full command output, saved under `.superpowers/sdd/`.

## Eyeball evidence (human, pre-captured)

Driving-run data was located in the sibling primary checkout
(`/Users/xuyin/Documents/Repository/qa-skills`), which is what
`resolveMainRepoRoot()` resolves to for every worktree of this repository
(git-worktree-aware root resolution in `lib/run-trace/paths.mjs`). The
dashboard server was started from this worktree's code
(`tools/run-dashboard/server.mjs`, i.e. the Stage 1 code under review) on
`127.0.0.1:4318` — port `4317` was occupied by an unrelated, already-running
dashboard instance serving the old checkout's pre-Stage-1 code, so evidence
was captured on `4318` instead to avoid disturbing that session. Both driving
runs were present on disk and used directly; no synthetic fixtures were
needed.

| # | What | Pass criterion | Result | Screenshot |
|---|---|---|---|---|
| S1-E1 | L0 desktop wrapping (`http://127.0.0.1:4318/`, 1440×900) | Feature→Gate all visible; BCIN-8194 skills wrap naturally; no document horizontal scroll | **PASS** — all 8 columns visible, 5 skill badges wrap onto 3 lines within the Skills column, Runs/Population/Status/Notes/Gate fully visible with no horizontal scrollbar | `output/playwright/error-analysis-dashboard/stage-1/l0-desktop.png` |
| S1-E2 | L0 mobile boundary (390×844) | Document does not scroll sideways; only `.tbl-wrap` may scroll; content not clipped | **PASS** — verified via `document.documentElement.scrollWidth === clientWidth` (390 === 390); `.tbl-wrap` scrollWidth/clientWidth also equal (350/350) so no overflow occurred at this content shape; header cells wrap onto multiple lines (natural growth, not clamped) | `output/playwright/error-analysis-dashboard/stage-1/l0-mobile.png` |
| S1-E3 | Credential-bearing spine — run `20260804T121337Z-20db7926`, click `coverage_spine.json` | L3 shows HTTP 200 and visible JSON with served SHA | **PASS** — HTTP 200, full JSON body rendered, `sha256 on disk` matches `sha256 in report`, green "bytes match the report" tag | `output/playwright/error-analysis-dashboard/stage-1/coverage-spine.png` |
| S1-E4 | Canonical rejected artifact — run `20260804T121337Z-20db7926`, click canonical `review_delta_BCIN-8194_phase5a_r1.md` | L3 shows rejected content, canonical identity, physical served path, HTTP 200 | **PASS** — L3 header shows the canonical identity path, an amber "served from …/review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_133904Z" line, HTTP 200, and the rendered rejected-round Markdown content | `output/playwright/error-analysis-dashboard/stage-1/rejected-review-deltas.png` |

The second driving run (`20260804T150842Z-d00df121`) was also verified via
direct API calls (not screenshotted, since S1-E3/S1-E4 only require one
evidence image each per the brief): `coverage_spine.json` returns HTTP 200
with 16,894 bytes and a SHA-256 header, and the canonical
`review_delta_BCIN-8194_phase5a_r1.md` row decorates to
`open_path` = `.../review_delta_BCIN-8194_phase5a_r1.md.rejected-20260804_160841Z`,
whose `view=rendered` response is `{"kind":"markdown", ...}` with the
rejected-round content.

## Investigation note (no code change required)

While capturing S1-E4 evidence, an early attempt via a since-superseded
dashboard server process returned `application/octet-stream` (not rendered
Markdown) for the relocated `.rejected-*` file, tripping the client's "unsupported
Content-Type" error path. Direct inspection of `withoutArchiveSuffix()` /
`REJECTED_ARCHIVE_SUFFIX` in `server.mjs`, plus a standalone Node
reproduction of the exact regex/path logic, confirmed the *code* strips the
`.rejected-<timestamp>` suffix correctly before the Markdown-extension check.
A clean restart of the dashboard server reproduced the correct
`{"kind":"markdown",...}` response for the identical request, confirming the
first result came from a stale/orphaned server process still bound to the
port from an earlier debugging attempt in this same session, not from a bug
in the reviewed code. No implementation change was made as a result of this
investigation.

## Files changed (Stage 1)

- `tools/run-dashboard/static/views/feature-board.mjs` — L0 `colgroup` + `bounded-table`
- `tools/run-dashboard/static/views/feature-row.mjs` — wrap-capable `.skill-badges` group
- `tools/run-dashboard/static/views/artifact-links.mjs` — `artifactAnchor` carries `openPath`/`identitySha256`
- `tools/run-dashboard/static/views/artifact-table.mjs` — wires `open_path`/`identity_sha256` into the artifact table link
- `tools/run-dashboard/static/views/artifact-viewer.mjs` — `$L3` shows identity vs. served path/hash separately
- `tools/run-dashboard/static/styles/shell.css`, `tables.css`, `viewer.css` — bounded L0 tracks, wrap-capable badges, served-path styling
- `tools/run-dashboard/artifactOpenPath.mjs` (new) — pure `artifactOpenCandidate` + `decorateArtifactOpenPaths`
- `tools/run-dashboard/server.mjs` — removes credential-scan refusal, decorates `open_path` server-side, re-confines on `/api/artifact`, strips `.rejected-*` suffix before Markdown/textual content-type checks
- Tests: `tableOverflow.test.mjs`, `tableOverflow.browser.test.mjs`, `artifactTable.test.mjs`, `server.test.mjs`, `artifactOpenPath.test.mjs` (new)

## Coverage map (from the brief)

| Milestone claim | Proven by | Status |
|---|---|---|
| Every L0 column is bounded and naturally wrapped | S1-A1, S1-A2, S1-E1, S1-E2 | ✅ |
| `coverage_spine.json` opens with real bytes | S1-A3, S1-E3 | ✅ |
| Canonical rejected artifacts open relocated bytes | S1-A1, S1-A3, S1-E4 | ✅ |
| Annotation identity and served-byte provenance stay distinct | S1-A1, S1-E4 | ✅ |
