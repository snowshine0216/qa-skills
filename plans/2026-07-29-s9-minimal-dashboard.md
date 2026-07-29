# Plan: S9-minimal — a read-only dashboard for per-phase scrutiny

Status: **built** 2026-07-29 — `tools/run-dashboard/` (see its README), `lib/run-trace/dashboard/viewModel.mjs`,
`.claude/launch.json`. Every row of the Verification table below was executed against BCIN-8194's real
data, including the mid-flight row: BCIN-8171's `20260729T032131Z-ea228563` renders `in_progress` /
`not_yet_evaluated` with 0 violations, recomputed in memory because that live run has no committed
report yet.
Parent plan: [`plans/2026-07-26-run-trace-observability.md`](2026-07-26-run-trace-observability.md) revision 3, step S9
Trigger: reorder requested 2026-07-29 — build the dashboard **before** the stratified-5, so each
stage of BCIN-8194 is scrutinized rather than five more runs produced blind.

## Context (required)

**The plan already gates S9 on the pilot, not on the backtest.** `plans/…observability.md:566` —
*"PILOT … Decision 11's evidence gate: S7–S9 are scoped after reading it."* The pilot is complete
(`docs/handoffs/2026-07-29-bcin-8194-traced-pilot.md`) and its report is on disk. The earlier
"S9 after the stratified-5" sequencing came from the handoff chain, not from the plan. This reorder
returns to the plan.

**The data is already there.** `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/run_report.json`
(74 KB) contains, verified this session:

| Section | Content |
|---|---|
| `stages[14]` | 13 `closed`, 1 `not_run` (phase4c — `drafting_mode: legacy`, exactly as the plan predicted). phase5a carries **2 attempts**. |
| `errors.failed_stages[10]` | phase2_5 invalid spine dimension; phase4_5 reservoir mismatch (expected 22, got 24) + invalid verdict categories; phase5a/5b `validation-failed` halts; phase7 ×4 execution-contract schema failures **plus a bare `SyntaxError: Unexpected end of JSON input`** |
| `errors.gate_failures[4]` | all phase5a/5b — context coverage, artifact inventory, fixture feasibility, reviewed-coverage preservation |
| `errors.steps_by_path[2]` | `confluence_page_title` skipped — *confluence credentials absent* (**this answers the plan's P0 gap-2b**); `jira_feature_summary` skipped — no summary |
| `completeness` | `fail`, 4 × `missing_declared_artifact` |
| `llm_calls[11]`, `artifacts[26]`, `metrics{26}` | 0 unmeasurable — every metric sourced |

Four BCIN-8194 reports exist (20 KB, 21 KB, 68 KB, 75 KB), so L1 has real rows.

**S7 landed** (`lib/run-trace/crossRunIndex.mjs`, `indexIo.mjs`, `cli/runTrace.mjs`), so the index,
the eligibility floor and the run enumeration the dashboard needs are done and tested. The dashboard
is a *rendering* layer over `buildCrossRunIndex` + `buildRunReport`; it computes nothing new.

**Mockup**: `docs/2026-07-26-run-trace-observability/dashboard-mockup.html` (55 KB). Its headings
are `All features` / `run timeline` / **`Metric deltas`** / run detail / artifact. The parent plan
explicitly cuts deltas, sparklines, the LLM narrative card, the archive sheet and the soft-cap
banner, and corrects 16 phases to 14. So the mockup is followed for **IA and visual language**, not
literally.

## Decisions likely to change (required)

| # | Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|---|
| 1 | **Server or static** | **Thin read-only node server** (fix-tracker pattern, `skills/fix-tracker/scripts/server.mjs` is 68 lines). Runs the reducer on demand so a mid-flight run renders. | Static self-contained HTML per run (parent decision 18's alternative) | **Low.** No write path means no state to migrate. If it turns out only finalized runs are ever read, the server collapses to a file writer. |
| 2 | **No annotations, no write endpoint** | Read-only. `POST /api/annotate` is **not** built. | Build S8 alongside (parent plan's S9 includes annotate) | **Low, and it is the parent plan's own test.** Blind spot 8: *"Annotations are only worth it if something consumes them … If that link is never built, drop annotations and save the server."* No `lib/eval-harness` consumer exists across three handoffs, so annotations stay unbuilt. |
| 3 | **Error analysis is a first-class view, not a sub-tab** | A per-phase **Errors** column on L2 plus a dedicated error panel, because per-phase scrutiny is the stated purpose of this reorder. | Errors only inside each expanded phase row (mockup's shape) | **Low.** Pure presentation. |
| 4 | **Reads `run_report.json` from disk; regenerates only when absent or stale** | Serve the committed report; regenerate via `buildRunReport` when the trace is newer. | Always regenerate | **Low.** Always-regenerate is correct but re-reads every trace on every page load; S7's TODOS already flags that cost. |
| 5 | **No delta column anywhere** | Facts side by side, per parent plan. | Follow the mockup's `Metric deltas` heading | **Low to build, high if wrong.** At n=2 per feature with two different git shas, a delta is two numbers and a subtraction across unknown generators. |
| 6 | **Port + launch** | `.claude/launch.json` entry + `preview_start`, port 4317 | Ad-hoc `node server.mjs` | **Low.** |

## Assumptions & open questions (required)

**Assumptions**
1. "Minimum requirements" = L0 → L1 → L2 → L3 navigation, per-phase error analysis, and nothing
   else. No auth, no annotations, no control plane, localhost only.
2. "Follow the mockup" = its information architecture and visual language, with the parent plan's
   six documented corrections applied. Where mockup and plan conflict, **the plan wins**.
3. BCIN-8194 is the first and only feature that must render well; everything else is a bonus.
4. Read-only means the dashboard may not re-run phases, edit run state, or approve gates.

**Open questions — none blocking.** Flagging one for your call *later*, not now: whether the
`SyntaxError: Unexpected end of JSON input` in phase7's `failed_stages` deserves its own upstream
fix. It is a real defect the dashboard will make obvious; it is not this plan's job to fix it.

## Steps

TDD per CLAUDE.md — tests first, pure view-model separated from I/O.

- **S9.1 — view model (pure).** `lib/run-trace/dashboard/viewModel.mjs`: `buildL0`, `buildFeatureTimeline`,
  `buildRunDetail`, `buildPhaseErrors`. Pure functions over the S7 index + a run report; no `node:fs`.
  Added to the `tracePurity` allowlist.
  *Verify:* `npx vitest run lib/run-trace/tests/dashboardViewModel.test.mjs`; purity gate green.
- **S9.2 — server (I/O).** `tools/run-dashboard/server.mjs`, fix-tracker pattern. Routes:
  `GET /` (L0), `/api/index`, `/api/feature/:skill/:feature`, `/api/run/:skill/:feature/:runId`,
  `/api/artifact?path=` (path-confined to the run dir).
  *Verify:* subprocess smoke test — boot, `curl` each route, assert shape and a 403 on traversal.
- **S9.3 — static UI.** `tools/run-dashboard/static/dashboard.html`, self-contained, mockup's visual
  language. L2 renders **all 14 phases** including `not_run`, each expandable to inputs / outputs /
  errors / gates / LLM calls.
  *Verify:* drive it in the browser pane against the real BCIN-8194 report; screenshot.
- **S9.4 — launch config + docs.** `.claude/launch.json` entry; a short section in the plan's parent
  doc pointing at it.
  *Verify:* `preview_start` boots it and L0 renders.

## Verification (required)

| Outcome | Exact check |
|---|---|
| L0 lists every feature | `curl :4317/api/index` returns 40 features / 55 runs, matching `runTrace.mjs index` |
| Eligibility is visible, not hidden | A pre-S0 run renders `unstamped` and is excluded from any aggregate, still listed |
| L1 shows BCIN-8194's 4 runs with **no Δ column** | grep the served HTML for a delta/sparkline element → 0 hits |
| L2 renders all 14 phases | phase4c present with `not_run` and its reason; phase5a shows `attempts: 2` |
| **Per-phase error analysis** | phase7 shows its 5 failures incl. the `SyntaxError`; phase4_5 shows "expected 22, got 24"; phase5a/5b show all 4 gate failures |
| Skipped steps carry reasons | `confluence_page_title` renders *confluence credentials absent* |
| Mid-flight renders | BCIN-8171's in-flight run lists `in_progress` with `not_yet_evaluated`, not violations |
| L3 serves real bytes | `/api/artifact` returns a file whose sha matches disk; `../` traversal is refused |
| No write path exists | grep the server for `POST`/`PUT`/`DELETE` → 0 hits |
| No LLM in any path | no LLM client imported anywhere under `tools/run-dashboard/` |
| No regression | `npx vitest run lib/run-trace/tests/` green; full suite unchanged vs the known-red baseline |

## Out of scope (required)

- **Annotations and `POST /api/annotate`** — decision 2; S8 stays gated on a consumer.
- **Run-vs-run deltas, trends, sparklines** — parent plan cuts them; n=2 across two git shas.
- **The stratified-5.** Deferred by this reorder. BCIN-8171's run 1 stays paused at phase 2.5 and is
  resumable; nothing is discarded.
- **Fixing the upstream defects the dashboard reveals.** It surfaces them; fixing is separate work.
- **Auth, hosting, multi-user.** Localhost operator tool.
- **Any control-plane action** — no re-running phases, no editing run state, no approving gates.
- **qa-browser-test wiring** beyond what the shared index already lists.
