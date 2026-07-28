# Handoff — BCIN-8194's four upstream fixes (landed) + what unblocks next

**Date:** 2026-07-29
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)
**Predecessor:** [`docs/handoffs/2026-07-28-bcin-8194-backtest.md`](2026-07-28-bcin-8194-backtest.md)

## Goal

Land the four upstream defects the 2026-07-28 gating backtest surfaced **before** the stratified-5,
so none of them is paid five more times. All four landed, plus the one open test debt in TODOS.md.

## Branch + PR

- Branch: `claude/bcin-8194-upstream-fixes` (worktree `.claude/worktrees/bcin8194-upstream-fixes`)
- Base: `main` at `6ba32ad4`

## Environment & ports

Nothing to bring up — every change is pure orchestrator logic plus two prompt surfaces. Node 22+ via
nvm. **A fresh worktree has no `node_modules`**; symlink the main checkout's before running vitest:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

(`node_modules` — no trailing slash — was added to `.git/info/exclude` so the symlink cannot be
committed; `.gitignore`'s `node_modules/` does not match a symlink.)

## Done (with evidence)

- [x] **Fix 1 — one `change_id` per traceability row.** New pure contract
      `scripts/lib/context/traceabilityRowContract.mjs` (`validateTraceabilityChangeIdCells`), wired
      into `postValidatePhase1` as a code-2 halt, plus a one-row-per-change rule in the phase-1 GitHub
      prompt. The module is also now the single home of the `change_id` column parser — the copy in
      `phase3RiskGate.mjs` is gone and `fixtureFeasibilityGate.mjs` imports the physical home (the
      qpo-ratchet rejected a re-export facade, correctly).
      Evidence: 13 contract cases + 3 wiring cases + 3 prompt cases green; the exact backtest cell
      `PR-16224 + PR-16279` halts phase 1 naming both ids.
- [x] **Fix 2 — phase 5a's no-diff baseline.** `resolvePreviousDraftPath` now resolves an *optional
      interposed phase* from the ACTUAL artifact on disk — `phase4_5` for phase5a, exactly as it
      already did `phase4c` for phase4b. A disabled/skipped 4.5 writes no draft, so absence still
      means `phase4b`.
      Evidence: 4 resolver cases + 2 gate-level cases; **proved red on `main`** in a detached worktree
      at `6ba32ad4` (3 failures) and green here.
- [x] **Fix 3 — phase-7 objects-manifest livelock.** `emitObjectsManifest` takes a `baselinePath`
      (defaults to `planPath`, so every other caller is byte-unchanged); `writeFinalizationCompanions`
      passes the phase's own input draft. Both the root manifest and the staged classifier output are
      judged against it.
      Evidence: the livelock reproduces at the `phase7PlanPromotion` level on `main` (pass 1 throws
      `OrchestratorSpawnSignal`), and the same three-consecutive-passes test is green with the fix.
- [x] **Fix 4 — dep-classifier keys `scenarios[]` by title.** All three facts (title is the join key
      / follow `From Common Setup CS-N` / `environment_prerequisites` cannot bind) are in
      `buildDepClassifierPrompt` **and** in `.github|.claude/agents/qa-dep-classifier.agent.md`. The
      agent definition was the real source of the invented ids: it said "by ID" and its schema
      examples literally showed `["scenario-08", "scenario-10"]`.
      Evidence: 7 prompt cases + 7 agent-definition cases, including one that scans every
      `"scenarios": [...]` example in the agent md and fails on any `scenario-\d` placeholder.
- [x] **Test debt — `finalizeSpineContract`'s `siblingPlansDisabled() ? null : manifest`.** Four
      direct cases (flag on, flag off, falsy values, and the invariant that nulling changes only the
      consumption check's view and never `source_accounting`).
      Evidence: mutation-checked — replacing the call site with a bare `siblingManifest.manifest`
      turns the flag-on case red.

## Remaining (ordered)

1. **S7** — cross-run index + eligibility floor. `runReportCli` already prints a four-run table; the
   eligibility floor matters because the two pre-S0 runs carry `fingerprint: unknown`.
2. **The stratified-5 backtest** — `BCIN-8171`, `BCIN-8038`, `BCVE-8234`, `BCED-4819`, `BCIN-8337`.
   No longer blocked on the four fixes.
3. **Re-decide S9** after the stratified-5. **S8 only if** an `lib/eval-harness` consumer is written
   first — unchanged.

Carried forward from the predecessor and still open: a `lib/eval-harness` case for fix 1 (a combined
`change_id` cell) was suggested but not written — the phase-1 halt covers the behavior, the harness
case would cover the *agent's* compliance with the new prompt rule.

## Deviations

- **`parseFirstTableCells` moved rather than duplicated.** Fix 1 needed the change_id column parser
  at phase 1. Copying it would have left two parsers for one column, so it moved to the new pure
  context module and `phase3RiskGate.mjs` imports it. The qpo-ratchet then rejected the back-compat
  re-export (`fixtureFeasibilityGate.mjs` was importing through a facade), so that consumer was
  repointed at the physical home too. This is why the diff touches `phase3RiskGate.mjs` and
  `fixtureFeasibilityGate.mjs`, which fix 1 did not name.
- **Fix 4 extended to the agent definition.** The task named `buildDepClassifierPrompt`. Fixing only
  the prompt would have left `.github/agents/qa-dep-classifier.agent.md` saying "by ID" with
  `scenario-08` in its schema examples — the instruction surface the classifier actually reads, and
  the likeliest origin of the invented ids. Both mirrors updated; parity is pinned by a test.
- **`source_scenario_id` deliberately left alone.** The two `*_fixture_bindings[]` arrays carry
  `source_scenario_id`, which looks like the same defect. It is consumed by qa-browser-test
  (`depClassifierBuilder`, the coverage contract), not by
  `executionCampaignGrouping`'s title join, and nothing in `qa-plan-orchestrator/scripts/lib` reads
  it. Changing it without evidence would be a guess.

## Gotchas & landmines

- **Known-red on `main`, not yours:** `qaSkillDocumentationDiagrams` ×2, `runPhase2_5` matching-digest,
  `featureKeyedBacklink`. `vitestConfigParity` ×2 and the isolation gate fail in ANY worktree because
  of the `node_modules` layout. Prove a suspected regression against a **detached worktree at
  `main`** — never `git stash`.
- **Never `cd` out of the worktree in a Bash call.** The session cwd resets to the main repo
  afterwards, and a later `cat >>` silently appends to the main checkout. It happened once this
  session (`objectsManifestEmitter.test.mjs`); caught by `git status` and moved. Use absolute paths.
- **`knowledge/raw/.gitignore` is `*`** — everything phase 7 collects is untracked and dies with a
  worktree. Rescue it before removing one. (Unchanged; nothing here writes there.)
- **A subagent that returns prose destroys the file it just wrote** — the orchestrator writes the
  response over `output_file`. Check the file on disk first. (Unchanged.)
- **`--no-design`, `--defer-risk` approvals and manual-gate owners must never be chosen by an agent.**
  Unchanged from both previous handoffs.
- Fix 3's `baselinePath` defaults to `planPath`. Any NEW caller of `emitObjectsManifest` that hands in
  a plan file its own pass rewrites must pass an explicit `baselinePath`, or it re-creates the
  livelock.

## Next command to run

```bash
node skills/qa-plan-orchestrator/scripts/lib/trace/runReportCli.mjs --feature BCIN-8194
```
