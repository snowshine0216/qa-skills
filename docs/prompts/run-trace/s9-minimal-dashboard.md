# S9-minimal — a read-only dashboard for per-phase scrutiny

**Model: Opus.** This is a judgement step, not well-specified implementation: most of the work is
deciding what a phase row must *say* so a recovered run does not read as a broken one, and
resisting the mockup where it disagrees with the plan.

---

Build the S9-minimal run-trace dashboard in `/Users/xuyin/Documents/Repository/qa-skills`, and make
it render **BCIN-8194**'s real data.

## Read first

- [`plans/2026-07-29-s9-minimal-dashboard.md`](../../../plans/2026-07-29-s9-minimal-dashboard.md) —
  the approved plan. Follow it.
- [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
  revision 3, step **S9** — the parent plan.
- [`docs/2026-07-26-run-trace-observability/dashboard-mockup.html`](../../2026-07-26-run-trace-observability/dashboard-mockup.html)
  — follow its information architecture and visual language, **not literally**. Where the mockup and
  the plan conflict, the plan wins (see "Already decided").

## Work location

Cut a worktree from `origin/main` (S9's dependencies are all merged; main was `db5df44e` /
VERSION `0.15.62.0` when this was written). A fresh worktree has no `node_modules` and every suite
fails without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout, and a `cat >>` or `git add -A` then lands in
the wrong tree.

## The data it must render

Feed it `qa-plan-orchestrator` / **BCIN-8194**, four real runs under
`output/qa-plan-orchestrator/BCIN-8194/runs/`:

| run id | status | gate | violations | llm | artifacts | fingerprint |
|---|---|---|---|---|---|---|
| `20260717T011413Z-6d796d22` | finalized | fail | 14 | 0 | 0 | `unknown` (pre-S0) |
| `20260724T084616Z-bd9fc994` | finalized | fail | 15 | 0 | 0 | `unknown` (pre-S0) |
| `20260727T111947Z-b9510658` | abandoned | fail | 2 | 9 | 12 | `fdaf65fa148d` |
| `20260728T034041Z-020d2b9d` | **finalized** | fail | 4 | 11 | 26 | `001757df1c13` |

**Primary target: `20260728T034041Z-020d2b9d`** — the instrumented pilot, 74 KB `run_report.json`,
26 metrics with **zero unmeasurable**. Its per-phase detail is the entire point of this step:

- 14 stages: 13 `closed`, 1 `not_run` — **phase4c**, which is CORRECT (`drafting_mode: legacy`
  closed the gate, so `qa-compress` never spawned). The parent plan predicted this exact row.
- **phase5a carries 2 attempts**: attempt 1 = 31 gates pass / **3 fail**; attempt 2 = 17 pass /
  **0 fail**. The UI must make it obvious this is the review loop **recovering**, not a failure.
  Rendering a bare "3 gate failures" here misreads a healthy run as broken — that misreading has
  already cost real time on this project.
- `errors.failed_stages[10]` — phase2_5 invalid spine dimension; phase4_5 "expected 22, got 24" plus
  invalid verdict categories; phase5a/5b `validation-failed` halts; phase7 ×4 execution-contract
  schema refusals **plus a bare `SyntaxError: Unexpected end of JSON input`**
- `errors.gate_failures[4]` — all phase5a/5b
- `errors.steps_by_path[2]` — `confluence_page_title` skipped (*confluence credentials absent* — this
  is the parent plan's P0 gap-2b question, answered) and `jira_feature_summary` skipped
- `completeness`: `fail`, 4 × `missing_declared_artifact`, all phase7

The two pre-S0 runs fingerprint to `unknown`. They must be **listed** but excluded from every
aggregate, showing `unstamped` — never silently dropped, and never grouped with each other as a
cohort. `'unknown' === 'unknown'` is true as a string and false as a claim.

## What already exists — do NOT rebuild it

S7 is merged. The dashboard is a **rendering layer** and computes nothing new:

| Module | Gives you |
|---|---|
| `lib/run-trace/crossRunIndex.mjs` | `buildCrossRunIndex(rows, {floor})`, `aggregateMetric` |
| `lib/run-trace/indexIo.mjs` | `collectIndexRows({mainRoot, skill, feature, now})` → `{ rows, walkErrors }` |
| `lib/run-trace/eligibility.mjs` | the version floor, `ELIGIBILITY` verdicts, cohort keys |
| `lib/run-trace/reportIo.mjs` | `collectRunInputs`, `generateRunReport` |
| `lib/run-trace/report.mjs` | `buildRunReport` — pure, safe against a live half-written run |
| `lib/run-trace/cli/runTrace.mjs` | the `index`/`prune` CLI; read it for the exit-code contract |
| `skills/fix-tracker/scripts/server.mjs` | 68 lines — the server pattern to copy |

## Build

TDD per CLAUDE.md — tests first, in `lib/run-trace/tests/`.

1. **`lib/run-trace/dashboard/viewModel.mjs` — PURE.** `buildL0`, `buildFeatureTimeline`,
   `buildRunDetail`, `buildPhaseErrors` over the S7 index plus a run report. No `node:fs`, no clock,
   no env. **Add it to `PURE_ENTRY_POINTS` in `lib/run-trace/tests/tracePurity.test.mjs`** — a module
   is covered only by being named there, and leaving it out silently exempts it.
2. **`tools/run-dashboard/server.mjs` — thin, READ-ONLY.** Routes: `GET /`, `/api/index`,
   `/api/feature/:skill/:feature`, `/api/run/:skill/:feature/:runId`, `/api/artifact?path=`
   (path-confined to the run dir; refuse `../`). Subprocess smoke test via `spawnSync`.
3. **`tools/run-dashboard/static/dashboard.html`** — self-contained. L0 → L1 → L2 → L3.
   **L2 renders all 14 phases** including `not_run`, each expandable to inputs / outputs / errors /
   gates / LLM calls. Per-phase error analysis is a first-class view, not a buried sub-tab.
4. **`.claude/launch.json`** (does not exist yet) with a `run-dashboard` entry on port 4317. Drive it
   with `preview_start` and screenshot it.

## Already decided — do not relitigate

- **No annotations, no write endpoint.** The parent plan's S9 includes `POST /api/annotate`; it is
  **cut**. Blind spot 8 is the plan's own test — annotations are only worth it if something consumes
  them, and no `lib/eval-harness` consumer exists across four handoffs. Grep the finished server for
  `POST|PUT|DELETE` → must be 0 hits.
- **No deltas, sparklines or trend columns.** The mockup has a `Metric deltas` heading; ignore it.
  n=2 per feature across two different git shas — a delta there is two numbers subtracted across
  unknown generators.
- **No LLM anywhere.** Every tag, metric, status and verdict is computed by code. Nothing under
  `tools/run-dashboard/` may import an LLM client.
- **Not a control plane.** No re-running phases, no editing run state, no approving gates.
- **14 phases, not 16.** The mockup says 16; `PHASE_ORDER` has 14.

## Verification — show executed output for each, in the same turn

| Outcome | Check |
|---|---|
| L0 matches the CLI | `curl :4317/api/index` agrees with `node lib/run-trace/cli/runTrace.mjs index` |
| Unstamped listed, not aggregated | the two pre-S0 runs render `unstamped` and are outside the population count |
| No delta UI | grep served HTML for delta/sparkline elements → 0 hits |
| All 14 phases | phase4c present as `not_run` with its reason; phase5a shows 2 attempts |
| Per-phase errors | phase7's 5 failures incl. the `SyntaxError`; phase4_5 "expected 22, got 24"; phase5a/5b all 4 gate failures |
| **Recovery is legible** | phase5a reads as recovered (3 fail → 0 fail), not as broken |
| Skip reasons | `confluence_page_title` renders *confluence credentials absent* |
| L3 serves real bytes | `/api/artifact` sha matches disk; `../` traversal refused |
| No regression | `npx vitest run lib/run-trace/tests/` green |

Then **screenshot the running dashboard showing BCIN-8194**. Do not claim done without it.

## Landmines that have cost real time

- **Known-red on main, NOT yours:** `qaSkillDocumentationDiagrams` ×2, `runPhase2_5`
  matching-digest, `featureKeyedBacklink`, plus the qa-browser-test `batch/*` and qa-plan-gap-miner
  `run.*` bash subprocess tests, which are **load-flaky** — failing case names shift between runs and
  some pass in isolation. Baseline ≈ 16 failed / 14234 passed across ~10 files. Prove any suspected
  regression against a **detached worktree at `origin/main`** — never `git stash`.
- **The Edit/Write tools convert a typed `\u0000` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. Build such strings programmatically in a node
  one-liner (`String.fromCharCode(92) + "u0000"`) instead of typing them.
- **`git commit --amend` amends HEAD**, which right after a merge is the MERGE commit, not your
  feature commit. Check `git log --oneline -2` first.
- **Another session works in the main checkout**, and `main` moves several times a day. Do not commit
  there, do not reset it.
- **`knowledge/raw/.gitignore` is `*`** — anything collected there is untracked and dies with a
  worktree. Rescue with `rsync -a --ignore-existing` before removing one.

## Ship

End with `/ship`. Expect `VERSION` and `CHANGELOG.md` merge conflicts — other sessions release
several times a day, so be ready to rebump past whatever version they took.
