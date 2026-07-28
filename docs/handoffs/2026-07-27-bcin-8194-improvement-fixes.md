# Handoff — BCIN-8194 qa-browser-test improvement fixes

## Goal

Implement `plans/2026-07-26-bcin-8194-improvement-fixes.md` — the v3 pipeline gaps and improvement
items mined from the BCIN-8194 run. Phases 1, 2, and 4 (4a/4b/4c) are shipped.
**Phase 3a is now shipped too** — see below. Phases 5, 6, 7 are untouched, each gated on its own
open question or explicitly ordered last.

## Branch + PR

- Phases 1–2: branch `claude/qa-browser-test-fix-plan-8335d3` — PRs #411 (Phases 1–2) · #412
  (SKILL.md line-count off-by-one + verb docs) · #414 (stray-file scan crash) — all merged.
  Commits: `90564d3` plan · `534a7d7` Phases 1a/1b/2a/2b · `8f76359` Phase 1c · `8e5d975` findings.
- Task A + Phase 4: branch `worktree-bcin8194-phase4-fixes` — [PR #420](https://github.com/xuyin_mstr/qa-skills/pull/420),
  merged. Commits: `cab60d91` frozen-fixture drift guards (Task A) · `7c9746d8` Phase 4a/4b/4c.
- **Phase 3a — implemented and shipped this session.** Worktree
  `.claude/worktrees/qa-bcin8194-stage5-reconcile`, branch
  `worktree-qa-bcin8194-stage5-reconcile` off `main` at `e1ffecaa`. PR:
  [#428](https://github.com/xuyin_mstr/qa-skills/pull/428) — **merged** (`0d1c03df`).
  All 13 commits, in order: `4d3c071d` checkpoint (handoff+plan) · `bcec47c2`/`b6d77484` Step 1
  (provenance stamp) · `de081c87` Step 2 (`v3ObjectReconcile.mjs`) · `649c6a7b`/`f4b0399c` Step 3
  (Stage 5 wiring) · `6ee9010c` Step 4 (status vocabulary) · `913da857` Step 5 (recovery verb) ·
  `b4401199` Fix 1 (final-review correctness fixes) · `f8017d35` Fix 2 (mass-descope diagnostic) ·
  `cb9f59f8` Fix 3 (messaging + docs) · `845c488d`/`43883904`/`af825ae6` doc corrections. Worktree
  and branch removed post-merge.

## Environment

Node 22+ via nvm (repo is on v25.8.1). No CI exists in this repo; the test suite is the only gate.
Every test here is offline (temp dirs + real subprocesses), nothing contacts MSTR.

```
npx vitest run skills/qa-browser-test lib
```

## Done (with evidence)

- [x] **Phase 3a — stale-fixture reconcile, all 5 plan steps + 3 review-driven fixes.** Full plan:
      `plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md`. Delivered via
      subagent-driven-development: one implementer + one task-scoped reviewer per step (Step 1 and
      Step 3 each needed one fix round; Steps 2/4/5 passed clean first try), then a final
      whole-branch review (opus) that found 6 Important + 3 Minor issues, all triaged with the user
      and fixed (3 fix commits, each independently reviewed clean), then a confirmation re-review
      that verified every finding actually resolved.
  - **Step 1 (`bcec47c2`, `b6d77484`).** `classifierPromotion.mjs` stamps every promoted
    `objects_to_create` with `source_plan_sha256` (sha256 of `context/qa_plan_input.md` at
    promotion time, `verifyPlanDigest`'s exact hash pattern). Spread-only, no mutation. Evidence:
    `classifierPromotion.test.mjs` 15/15, incl. a `JSON.parse`-spy test that catches an in-place-
    mutation regression the first mutation-guard test structurally could not.
  - **Step 2 (`de081c87`, corrected by Fix 1 `b4401199`).** New pure
    `v3ObjectReconcile.mjs`: `assertObjectsFreshForV3` (fail-closed `OBJECTS_TO_CREATE_STALE`,
    including either side absent — Q2) and `reconcileObjectsToCreate` (title-crosswalk
    reachability, marks `out_of_scope` only when every referencing binding is confirmed
    unreachable). Fix 1 corrected a real deviation the final review caught: an ambiguous scenario
    title in the fresh parse was wrongly treated as confirmed-stale (demoting the object) instead
    of "cannot resolve, leave alone" per the plan's Assumption 2 — now a genuine three-way
    classification (`classifyBinding`: reachable / unresolved-ambiguous / confirmed-unreachable),
    proven with two distinct fixtures (ambiguous title vs. genuinely-deleted scenario id) rather
    than one assertion. Fix 1 also added: an unconditional keep-rule for any object still named by
    a live `acceptance_fixture_bindings` entry (Assumption 3 — never drop what might be needed), a
    guard against ever overwriting an already-terminal `created`/`partial`/`failed` status, and a
    corrected header comment. Evidence: `v3ObjectReconcile.test.mjs` 17/17.
  - **Step 3 (`649c6a7b`, `f4b0399c`; safety net added by Fix 2 `f8017d35`).**
    `runStage.mjs`'s `runObjectCreation` calls the freshness gate + reconcile before computing
    pending lists, strictly gated on `coverage_contract_version === 3` (v1/v2 byte-identical,
    regression-pinned). `out_of_scope` added to the stage-local `TERMINAL_STATUSES`. A fix round
    caught that the stage's `anyCreated` completion check didn't count `out_of_scope` as real work
    (would mis-report `'skipped'` instead of `'completed'` on a run where reconcile demoted every
    pending object). Fix 2 wires a mass-descope safety net (`everyReferencedObjectDemoted`, Fix
    1's Fix E): if a reconcile call ever demotes 100% of bound objects, a `debugAppend`/
    `formatProblemEntry` diagnostic fires — advisory only, doesn't change dispatch/completion
    behavior (see Gotchas — it needs `--debug` to be visible). Evidence:
    `runStageObjectCreationManifest.test.mjs` 28/28.
  - **Step 4 (`6ee9010c`).** `objectsManifest.mjs`'s `STATUSES`/`HANDOFF_TERMINAL` learn
    `out_of_scope` (fixes a confirmed handoff-completeness false-positive warning Step 3's fix
    round surfaced). `summarizeStatus`'s count-object literals get an `out_of_scope: 0` key
    (prevents a real NaN the `STATUSES` change would otherwise expose — repro'd before fixing).
    `reconciler.mjs`'s `completedCount` now counts `out_of_scope` as resolved work.
    `finalReportBuilder.mjs`'s report prompt instructs the agent that `out_of_scope` objects are
    descoped-as-stale, never partial/failed, and the all-clear message fires when every object is
    `created` or `out_of_scope`. Evidence: 3 test files, 106 passing combined.
  - **Step 5 (`913da857`, messaging fixed by Fix 3 `cb9f59f8`).** New
    `reset-dependency-classification <runDir>` verb (`v3AdminCli.mjs` + `runStage.mjs` dispatch) —
    resets ONLY `task.stages.dependency_classification` to `pending` via the existing pure
    `resetStage`, going through the normal `loadState`/`saveState` flow (unlike its bypassing
    siblings `waive-gate`/`reingest-unit`). Deliberately does NOT delete the stale
    `objects_to_create/` store (Q1). Fix 3 closed a real gap the final review found: the verb's
    confirmation message now proactively names the exact canonical path and warns that Stage 2
    will hit `OBJECTS_ALREADY_EXISTS` unless it's removed first (Q1's own recommendation, not
    implemented until this fix); the staleness error's suggested next step is now a real,
    copy-pasteable `node .../runStage.mjs reset-dependency-classification <runDir>` command
    (was "re-run" with no `<runDir>` — wrong tense, not runnable). Documented in `SKILL.md`
    (609/620 lines) and `reference/cli-flags.md` alongside `waive-gate`/`reingest-unit`/`rebind`.
    Evidence: `v3AdminCli.test.mjs` 6/6 (incl. a real subprocess dispatch-boundary test).
  - **No regressions.** `npx vitest run skills/qa-browser-test lib`: baseline **2 failed / 5624
    passed / 4 skipped** (both pre-existing, unrelated — see Gotchas) → final **2 failed / 5665
    passed / 4 skipped** — only the same 2 pre-existing failures remain. `bcin8194Compat.e2e.test.mjs`
    unchanged (8 passed / 4 skipped). No file under `output/qa-browser-test/BCIN-8194/**` touched
    (grep-confirmed across all 11 commits). `skills/qa-plan-orchestrator` genuinely untouched by
    this branch (`git diff e1ffecaa..HEAD --stat -- skills/qa-plan-orchestrator/` is empty) — see
    Gotchas for why that suite still shows failures on this worktree right now (unrelated to this
    branch).

## Remaining (ordered)

- [x] ~~**runStage.mjs decomposition — separate workstream, plan not yet written.**~~ **DONE and
      merged 2026-07-28.** The file is now **64 lines**, down from 3,744, across 8 slices into 34 new
      modules. The ratchet was extended to qa-browser-test as this entry anticipated
      ([#432](https://github.com/xuyin_mstr/qa-skills/pull/432)), the decomposition landed as
      [#436](https://github.com/xuyin_mstr/qa-skills/pull/436), and 8 dead imports found en route went
      separately as [#433](https://github.com/xuyin_mstr/qa-skills/pull/433). Phase 3a's tests were
      indeed the safety net and stayed green throughout; no refactor was mixed with a behavior change.
      **Follow-ups (comment reconciliation across 17 files, the D1 main-guard gap, and the
      function-level work the move did not do) are tracked in
      `docs/handoffs/2026-07-28-runstage-decomposition-complete.md`.**
- [ ] **Phase 5** — gated on plan open question **Q3** (canonical per-fixture privilege source).
      Lockout safety is non-negotiable: privilege *query* on an existing session, never a login probe.
- [ ] **Phase 6** — Stage 5 parallel dispatch, opt-in, explicitly last and largest.
- [ ] **Phase 7** — gated on **Q4** (`mail_sink` / `QA_MAILSINK_URL` env role).

## Deviations

Recorded in the plan doc itself. Phase 3a's own investigation-vs-implementation deviation
(the original "no join key" premise was disproved, superseded by the actual staleness root cause)
is documented in the plan doc's own Context section and the prior HANDOFF revision — not repeated
here.

## Gotchas & landmines

- **BCIN-8194's run is CLOSED.** Never `--resume` it and never edit
  `output/qa-browser-test/BCIN-8194/task.json`. Never re-create its 17 live Stage 5 MSTR objects on
  `tec-l-1183620.labs.microstrategy.com` (`SUB_SnapshotByFormat` was deliberately mutated
  Snapshot→Email — permanent, intentional, do not "restore" it).
- **A v3 run whose `objects_to_create` predates this branch has no `source_plan_sha256` stamp and
  will fail closed with `OBJECTS_TO_CREATE_STALE` the first time it reaches Stage 5 after this
  merges — by design (Q2: absent-stamp is never vacuously fresh), but with no automatic migration.**
  The recovery path is: run `reset-dependency-classification <runDir>` (resets Stage 2 to pending),
  manually remove the run's `objects_to_create/` directory (the verb deliberately does not do this
  — Q1), then resume the run so Stage 2 regenerates a freshly-stamped store. Confirmed via user
  check before merging: no such in-flight run was known to be active on this machine at merge time.
  Worth a line in `SKILL.md`'s `OBJECTS_TO_CREATE_STALE` mention if this bites anyone.
- **The mass-descope safety-net diagnostic (`everyReferencedObjectDemoted` → `debugAppend`) is
  silent by default.** `debugAppend` only writes when `DEBUG_MODE=true`, which `run.sh` only sets
  under `--debug`. A run where reconcile demotes 100% of bound objects still reports `'completed'`
  and the final report still says "created cleanly" (both correct — the objects genuinely aren't
  needed) but the diagnostic explaining *why* only shows up if the run was `--debug`'d. This was
  the explicitly-approved minimal version of the guard (vs. a harder failure mode) — known
  trade-off, not an oversight.
- **`bcin8194Compat.e2e.test.mjs` and `skillMdLineCount.test.mjs`'s original failures are fixed**
  (PRs #412, #420) — do not expect them anymore. **Current pre-existing failures are 2, in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`**, unrelated to qa-browser-test/BCIN-8194:
  root-caused to commit `9a2e1b2b`, a separate `qa-skill-enhancements-docs` workstream. Do not fix
  here without confirming ownership.
- **`skills/qa-plan-orchestrator` shows failures on THIS worktree right now that are NOT caused by
  this branch** (confirmed: zero file overlap via `git diff e1ffecaa..HEAD --stat --
  skills/qa-plan-orchestrator/`). Two independent causes observed: (1) a digest-gate test
  (`runPhase2_5.test.mjs`) timing out at exactly 30000ms under load from a concurrent session's
  vitest run — the exact documented false-failure pattern from Phase 4 verification (see below);
  (2) `vitestConfigParity.test.mjs` failing with `ENOENT` on this worktree's own
  `node_modules/vitest/package.json` — an install-state fact of this worktree, not a code fact.
  `main` has moved forward since this branch's merge-base (`e1ffecaa` → newer, unrelated
  `run-trace` work from another session) — if you're picking this branch back up, `git fetch` and
  re-check before assuming anything here is stale.
- **This machine runs many concurrent worktree sessions.** A test can time out under load from a
  *different* session's vitest process with zero relation to your own changes. Check
  `ps aux | grep vitest` before concluding a timeout is a real regression.
- **Adding a stage-boundary binding assertion breaks any fixture using a fake `strategy_test_run_dir`.**
  ~90 such fixtures existed. Use `skills/qa-browser-test/scripts/test/helpers/strategyTestRun.mjs`
  (`seedStrategyTestRun(dir)`) to seed a real active run rather than weakening the assertion.
- **Journal events gained an `attempt` field.** Anything deep-equalling a v3 journal event needs it.
- **`checkAmplificationGates` returns `{ok, failures, waived}`**, takes an optional waiver argument.
- Run any skill's `run.sh` from the **main repo**, not a worktree — `run_dir()` derives paths from
  the script's own location.

## Next command to run

If continuing `runStage.mjs` decomposition: read this file's "Remaining" section first, then write
a plan (this is architecture-touching — plan gate applies) before touching code. Establish the
`skills/qa-browser-test lib` baseline first (expected: **2 failed**, both pre-existing — see
Gotchas above):

```
npx vitest run skills/qa-browser-test lib
```
