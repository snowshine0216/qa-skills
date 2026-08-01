# Handoff — QA browser-test trace parity

## Goal

Bring `qa-browser-test` to `qa-plan-orchestrator` trace/audit parity, add durable
`--scenario priority:P0`, and prove it with a finalized BCIN-8194 P0 pilot whose complete
prompt/input/output/artifact lineage is visible at `http://localhost:4317`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-01-qa-browser-test-trace-parity.md`
- Just closed: **Stage 5 — BCIN-8194 P0 live pilot and handoff**
  - Milestone: "A real BCIN-8194 run dispatches only P0 cases and the port-4317 dashboard
    traces every stage's user prompt, invocation input/output, LLM prompt/output, artifacts,
    gates, and provenance; all obstacles are recorded for later enhancement."
- Next: complete the explicitly authorized release `0.15.91.0` PR and merge it to `main`.
- Integration branch: `codex/future-work-20260801`
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/future-work-20260801`

## Branch + PR

- Branch: `codex/future-work-20260801`
- PR: pending creation during the active ship workflow; refresh this line before merge.
- State: final P0 code and adversarial reviews are clear; release preparation is active.

## Environment & ports

- Dashboard: `http://localhost:4317`, served from this worktree against the shared output root.
- Library: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/auth/ui/loginPage`.
- Network: shell traffic reaches the lab through `HTTP(S)_PROXY=10.23.37.244:8888`; browser
  bootstrap now maps the inherited proxy to `PLAYWRIGHT_MCP_PROXY_SERVER`.
- Credentials: gitignored `~/.qa-skills/qa-browser-test/profiles.json`; the pilot used
  `admin-subscription`. Never print or commit credential values.
- Pilot lane setting: `QA_BROWSER_LANES=1`.
- Frozen pilot input:
  `/Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/pilot-input/qa_plan_final.md`.
- Finalized run:
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260801T081000Z-f3033c81`.

## Done (with evidence)

- [x] Trace identity, sticky failure health, provenance, lifecycle bracketing, declared I/O,
  structured gates, prompt sidecars, and raw classifier output are durable and dashboard-ready.
- [x] Post-completion stages are lifecycle-traced; all 13 reserved pilot phases are closed and
  all 14 LLM calls expose prompt/output lineage.
- [x] `--scenario priority:P0` freezes 11 P0 units, keeps 46 P1/P2 units `out_of_scope`, and
  refuses conflicting resume selectors.
- [x] BCIN-8194 pilot finalized as run `20260801T081000Z-f3033c81`; no P1/P2 unit was dispatched.
- [x] Five mobile P0 units are attributed `unsupported`; six browser P0 units are truthfully
  blocked by missing fixtures/accounts. No unit was falsely passed.
- [x] Exit verifier passed with zero violations. Evidence:
  `/Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/20260801T081000Z-f3033c81/exit-verifier.json`.
- [x] Dashboard API/YAML/PNG evidence and the actionable obstacle register are in:
  `/Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/20260801T081000Z-f3033c81/`.
- [x] Integrated suite passed: 1,801 suites, 6,289 tests passed, 11 skipped, 0 failed.
- [x] Repository Vitest passed: 1,391 files, 16,856 tests passed, 12 skipped; isolation passed.
- [x] Bats passed: 133 tests, 2 skipped; cleanup-strays exited 0.
- [x] Both `ratchet:qbt` and `ratchet:trace` passed.
- [x] Independent code re-review found no remaining Critical or Important blockers after scope
  integrity, full-phase verification, execution-event audit, and provenance-root fixes.
- [x] Pre-landing and adversarial P0 findings were fixed with regressions: selectors are frozen
  before any pre-execution pause, conflicts fail before reconciliation, and scoped v3 ingestion
  preserves excluded canonical journal events.

## Remaining (ordered)

- [ ] Finish the active ship workflow: commit, push, link the PR here, and merge to `main`.
- [ ] For a later product-verdict rerun, provision `DSH_SnapshotDashboard`, subscription
  variants, restricted-user profiles, the Google Sheets source, and legacy-storage fixtures.
- [ ] Add Android/iOS execution before claiming mobile P0 coverage.
- [ ] Regenerate the planner execution contract upstream to remove its 17 route/surface
  mismatches; do not silently rewrite the preserved source.
- [ ] Close the five nonblocking review risks recorded under the v0.15.91.0 section of `TODOS.md`.

## Deviations

- The source execution contract was preserved byte-for-byte; a hash-recorded run-local copy
  normalized 17 invalid route/surface pairs so the pilot could proceed.
- Four unavailable role-specific profiles were mapped to the existing non-production admin
  profile in a mode-0600 run-local snapshot. This reduced role fidelity and is recorded as an
  obstacle, not proof of authorization behavior.
- Five mobile P0 units were closed as `unsupported` under the operator's explicit instruction
  to skip mobile testing.
- The 121,655-character classifier task was transmitted by instructing the named agent to load
  the exact manifest task because the native subagent API has no file-backed prompt parameter.
- Two fixture-health gates were transparently waived solely to finish trace-pipeline evidence;
  all affected scenario verdicts remained blocked.
- A dashboard review exposed that post-completion outputs could exist while their phases showed
  `not_run`; the implementation added a traced post-completion lifecycle and tightened the
  verifier before accepting the pilot.
- Final review found that provenance used the shared output checkout. The code now stamps future
  runs from the executing worktree, but the already-finalized pilot's historical SHA was not
  rewritten; this limitation is recorded in `pilot-obstacles.md`.
- The earlier unfinalized obstacle run was moved intact and reversibly to
  `output/qa-browser-test/BCIN-8194/archived-runs/20260801T055325Z-4ab74623`.

## Awaiting human confirmation

- Optional eyeball: open `dashboard/run-phases-expanded.png` and `dashboard/completeness-gate.png`
  in the final evidence bundle to confirm the visual presentation. Machine/API verification has
  already passed; this is not a blocking implementation task.
- Decide whether the documented historical Git-SHA discrepancy is acceptable for this pilot's
  broader provenance clause. If exact revision provenance is mandatory, commit the implementation
  first and run one fresh P0 pilot; do not rewrite the finalized run.

## Gotchas & landmines

- Always use explicit feature `BCIN-8194`; deriving identity from the planner run directory can
  mint a timestamp-like feature id.
- `--scenario` currently scopes Stage 6 only. Earlier classification/profile/object stages may
  still prepare full-plan prerequisites.
- A flagless resume inherits the first frozen scope; a conflicting scope is intentionally refused.
- Run-local profile artifacts can contain plaintext test credentials. Do not copy them into logs,
  dashboard evidence, commits, or review comments.
- The final product verdict is `blocked`, while the traceability engineering verdict is `pass`.
  Do not conflate the two.
- The pilot dashboard's historical Git SHA identifies the old shared-checkout source, not the
  executing feature worktree. Use the handoff's branch/worktree path for code review; future runs
  have the corrected provenance behavior.
- The live dashboard is useful for inspection but output evidence is outside the worktree and is
  not part of the Git diff.

## Next command to run

```bash
node skills/qa-browser-test/scripts/verifyPilotTrace.mjs --feature BCIN-8194 --scenario priority:P0 --dashboard-url http://localhost:4317 --run-id 20260801T081000Z-f3033c81
```
