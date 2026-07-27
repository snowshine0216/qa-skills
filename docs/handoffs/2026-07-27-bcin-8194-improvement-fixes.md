# Handoff — BCIN-8194 qa-browser-test improvement fixes

## Goal

Implement `plans/2026-07-26-bcin-8194-improvement-fixes.md` — the v3 pipeline gaps and improvement
items mined from the BCIN-8194 run. Phases 1, 2, and 4 (4a/4b/4c) are shipped. **Phase 3a is now
unblocked**: its "no join key" premise was investigated and disproved — the real cause is staleness,
and an approved plan exists (`plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md`).
**Implementing that plan is the next actionable item.** Phases 5, 6, 7 are untouched, each gated on
its own open question or explicitly ordered last.

## Branch + PR

- Phases 1–2: branch `claude/qa-browser-test-fix-plan-8335d3` — PRs #411 (Phases 1–2) · #412
  (SKILL.md line-count off-by-one + verb docs) · #414 (stray-file scan crash) — all merged.
  Commits: `90564d3` plan · `534a7d7` Phases 1a/1b/2a/2b · `8f76359` Phase 1c · `8e5d975` findings.
- Task A + Phase 4: branch `worktree-bcin8194-phase4-fixes` — [PR #420](https://github.com/xuyin_mstr/qa-skills/pull/420),
  merged. Commits: `cab60d91` frozen-fixture drift guards (Task A) · `7c9746d8` Phase 4a/4b/4c.
- Phase 3a investigation + plan (this refresh): worktree
  `.claude/worktrees/qa-bcin8194-stage5-reconcile`, branch
  `worktree-qa-bcin8194-stage5-reconcile` off `main` at `e1ffecaa`. **Nothing committed yet** — the
  only new file is the plan doc (untracked). No PR yet.

## Environment

Node 22+ via nvm (repo is on v25.8.1). `npm install` — **`node_modules` was absent at session start**.
No CI exists in this repo; the test suite is the only gate. There is no service to bring up: every
test here is offline (temp dirs + real subprocesses), and nothing contacts MSTR.

```
npx vitest run skills/qa-browser-test lib
```

## Done (with evidence)

- [x] **1a — surface-scoped fixture propagation.** `fixtureFailureEvents` now requires the same
      **unit** `surface` (never the campaign's) as well as the same fixture; `fixture_block_scope:
      "global"` on a result opts back into the old fan-out. Evidence: `campaignScheduler.test.mjs`
      12 passed, seeded from the 9 real BCIN-8194 units.
- [x] **1b — re-ingest superseded units.** Journal events carry `attempt`; a unit re-ingests when its
      on-disk `meta.json` attempt exceeds the journaled one. Derived blocks record `attempt: 0` so a
      falsely-propagated block is self-correcting. New `reingest-unit` verb. Evidence:
      `v3ExecutionRuntime.test.mjs` 7 passed (asserts on the journal, not derived status);
      `reingestUnitCli.test.mjs` 4 passed (subprocess).
- [x] **1c — checkout-proof strategy-test run binding.** Absolute path + originating checkout stored;
      `assertStrategyTestRunUsable()` at 6 stage boundaries; typed `STRATEGY_TEST_RUN_UNUSABLE`; new
      `strategy-test-run rebind` verb; loud `knowledge_save` skip surfaced in the final report.
      Evidence: `runBinding.test.mjs` 14 passed; `rebindRun.test.mjs` 8 passed incl. the end-to-end
      proof that a stranded run captures nothing and a rebound one writes a real `findings.jsonl` line.
- [x] **2a — recorded gate waiver.** `coverage_v3_gate_waiver.json` written only by the new
      `waive-gate` verb (requires `--reason` + `--approved-by`, refuses unknown gates), applied in
      `checkAmplificationGates`, recorded in `coverage_v3_metrics.json`, rendered in the final report.
      Evidence: `gateWaiverStage.test.mjs` real subprocess — without a waiver the run still throws and
      has **no** `end` event; with one it completes and `events.jsonl` gains the terminal `end` event
      for `execution`. **That is improvement item 4's proof.**
- [x] **2b — Stage 8.6 v3 awareness.** `runReproReport` branches on `coverage_contract_version === 3`;
      v1/v2 byte-identical including the `PROGRESS_MISSING` throw. Evidence:
      `reproReportBuilder.test.mjs` 53 passed.
- [x] **No regressions (Phases 1–2).** Branch-point baseline **3 failed / 5224 passed** → **3
      failed / 5313 passed** (+89). Same 3 pre-existing failures. `skills/qa-plan-orchestrator` 465
      files / 4593 passed.
- [x] ~~Document the 3 new operator verbs in SKILL.md~~ — done in **PR #412**. The budget test was
      counting a trailing newline as a line (`split('\n').length` = real+1), so a check named
      "200 to 600" enforced 599 and SKILL.md was never actually over. Counting fixed, ceiling
      raised to 620, verbs documented in SKILL.md + `reference/cli-flags.md`.
- [x] ~~Stray `.DS_Store` crashed stage scans~~ — done in **PR #414**. Four sites did
      `readdir(scenarios/)` over NAMES then opened `<name>/result.json`; `readJson` only swallows
      ENOENT so a stray file raised ENOTDIR. Now `listUnitDirNames()` enumerates DIRECTORIES.
      `.DS_Store` was already gitignored — irrelevant, these scans read the filesystem, not git.
- [x] **`bcin8194Compat.e2e.test.mjs` made honest (PR #420).** 2 reported failures plus a 3rd,
      previously-unflagged `beforeAll` hook throw (vitest's `Tests` tally doesn't count hook errors,
      so it hid in plain sight) all traced to verifiable, on-disk drift facts about the real,
      permanently-aged BCIN-8194 fixture — never a code bug. New
      `skills/qa-browser-test/scripts/test/helpers/frozenFixtureDrift.mjs` computes 3 checkable
      predicates from the actual run directory; `it.skipIf`/`describe.skipIf` gate only the
      specific assertions each predicate falsifies. 8 of the affected describe block's 10
      assertions, and the entire other describe block, still run unconditionally against real
      production bytes. Rejected a committed synthetic fixture — faithfully reproducing the ~10
      mutually-consistent artifacts `runStage.mjs execution`/`reconcileCli.mjs` read risks a
      fixture that passes because it was tuned to, not because it's honest. Reasoning + which
      failure modes each option does/doesn't catch are in the file header. Evidence: 3x isolated
      re-run, stable.
- [x] **Phase 4a — per-stage token attribution (PR #420).** `collectRunUsage`'s `stageFiles`
      extended beyond `RUN_LEVEL_STAGE_KEY` with `dependency_classification`
      (`dep-classifier.usage.json`) and `final_report` (`final_report.md`); wired into
      `aggregateEvents`'s previously-unused `usageReports` param. `reportBuilder.mjs`'s "per-stage
      attribution not recorded" line is now conditional on `tokens_covered_stages`. Deliberately
      NOT covered: `object_creation`/`execution` (need summing across many per-unit files, not
      first-match) and `test_plan` (shard count varies per run) — noted in code as future work, not
      silently dropped.
- [x] **Phase 4b — two usage-capture holes, two fixes (PR #420).** `qa-test-planner`'s shard prompt
      (`shardContext.mjs`) never appended `## Usage` because its own rule 2 ("never add a new
      heading") forbade it — an unresolved contradiction, not an oversight. Now appends
      `USAGE_REPORTING_INSTRUCTION` with an explicit exception carved into rule 2. `dep-classifier`'s
      output_file is JSON and its contract forbids markdown outright; `readMarkdownUsage`
      (`runUsageAggregator.mjs`) now routes any JSON `output_file` to a sibling
      `<label>.usage.json` sidecar instead of ever risking a spurious `parseAgentUsageBlock` match
      (pinned with a trap test — a `<usage>` tag embedded inside JSON content). The sidecar is
      backfilled by the orchestrator via estimation (`backfillDepClassifierUsageSidecar`), mirroring
      the existing "orchestrator does it now" pattern for `qa-object-creator`/`qa-scenario-executor`
      — not agent self-reporting. Removed the now-provably-false "Always include the `## Usage`
      section" line from `qa-dep-classifier.agent.md` (both `.claude/` and `.github/` copies).
- [x] **Phase 4c — generalized span-vs-active duration (PR #420).** New `sumActiveSpawnMs`
      (`lib/cost-tracker/index.mjs`) pairs the existing `spawn` marker with a new `agent_complete`
      marker (`appendAgentCompleteEvent`) by `(stage, attempt)` — the single-spawn-stage
      counterpart to `sumActiveObjectMs`'s per-object pairing. `aggregateEvents`/`reportBuilder.mjs`
      generalized to any stage with such a pair, without touching `object_creation`'s existing
      path. Wired `dependency_classification`'s real completion point in `runStage.mjs`; verified
      via a real subprocess resume in `runStageDependencyClassification.test.mjs`. **Does not**
      retroactively determine whether BCIN-8194's own 13h47m span hid a real stall — that run
      predates `agent_complete` instrumentation, so the question stays open, per the plan ("do not
      assume it did").
- [x] **No regressions (Task A + Phase 4).** `npx vitest run skills/qa-browser-test lib`: this
      session's TRUE baseline (fresh worktree, not the prior session's stale count) was **4 failed
      / 5318 passed** — 2 in `bcin8194Compat.e2e.test.mjs` (the ones named above) + 2 pre-existing,
      unrelated failures in `lib/tests/qaSkillDocumentationDiagrams.test.mjs` (root-caused to
      commit `9a2e1b2b`, a separate `qa-skill-enhancements-docs` workstream — out of scope, see
      Gotchas). After: **2 failed / 5349 passed / 4 skipped** — only the 2 pre-existing unrelated
      ones remain.

## Remaining (ordered)

- [ ] **Phase 3a — plan approved, implementation not started. THIS IS NEXT.** Follow
      `plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md`, NOT the original plan's step
      3a (whose premise was wrong — see Deviation 1). Five steps: stamp `source_plan_sha256` at
      classifier-promotion time → new pure `v3ObjectReconcile.mjs` (fail-closed
      `OBJECTS_TO_CREATE_STALE` + title-crosswalk reconcile) → wire into Stage 5 before the pending
      filter → teach `out_of_scope` to the status enum + final report → add
      `reset-dependency-classification` operator verb. Contained entirely in `skills/qa-browser-test`:
      **no qa-plan-orchestrator change and no manifest schema bump needed.**
      Two open questions answered by the user in-session: (Q1) the recovery verb resets stage status
      only, does NOT delete the stale store — `installObjectsManifest`'s existing
      `OBJECTS_ALREADY_EXISTS` guard surfaces the conflict; (Q2) a v3 manifest with an absent
      `plan_sha256` fails closed too, never treated as vacuously fresh.
- [ ] **runStage.mjs decomposition — separate workstream, plan not yet written.** Raised in-session.
      The file is **3,693 lines, 5x the next-largest module** (730); `runExecution` alone is ~566 and
      `runObjectCreation` ~350. The repo's real 200-line ratchet (`test-support/qpo-ratchet`,
      `OVERSIZED_MODULE_LINES = 200`) covers **qa-plan-orchestrator only**, which is why this drifted —
      any decomposition plan should extend the ratchet to qa-browser-test or it will drift again.
      Constraints: **94 files** reference runStage.mjs and `run.sh` spawns it **by path** in 8 places,
      so that path must stay stable. Agreed sequencing: do Phase 3a FIRST (it adds only ~15 lines
      there, and its new tests become the refactor's safety net); never mix the refactor with a
      behavior change or bisection is lost. Optional middle path: extract `runObjectCreation` as a
      pure no-behavior-change commit 1, then Phase 3a as commit 2 in the same PR.
- [ ] **Phase 5** — gated on plan open question **Q3** (canonical per-fixture privilege source).
      Lockout safety is non-negotiable: privilege *query* on an existing session, never a login probe.
- [ ] **Phase 6** — Stage 5 parallel dispatch, opt-in, explicitly last and largest.
- [ ] **Phase 7** — gated on **Q4** (`mail_sink` / `QA_MAILSINK_URL` env role).

## Phase 3a re-investigation (2026-07-27) — the join key exists; the data was stale

Supersedes Deviation 1's conclusion. Full write-up + the plan it produced:
`plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md`.

**The problem is a missing freshness invariant, not a missing join key.** Nothing stamps
`objects_to_create` with the plan revision it was derived from, and nothing checks that stamp against
the frozen manifest's `plan_sha256` before Stage 5 dispatches.

Evidence (all re-verifiable; the probe used a synthetic fixture, never BCIN-8194's data):

1. **Legacy v1/v2 already joins on exactly the key we need.** `manifestBuilder.mjs:20-42`
   (`buildBindingLookup`/`resolveFixture`) resolves each check's `fixture_name` from
   `objects_to_create.iteration_fixture_bindings` keyed on `(source_scenario_id, dimension, value,
   surface)`. It works because both artifacts derive from the SAME `qa_plan_input.md` `Iterates:`
   lines — one via `parseQaPlan`, one via the qa-dep-classifier agent, which `BINDING_RULE`
   (`depClassifierBuilder.mjs:20`) instructs to copy them verbatim.
2. **v3 never reads objects_to_create, and its staleness check never re-derives from it.**
   `runStage.mjs:813-827` builds the v3 manifest solely from `consumption.contract`. Contrast v2 at
   `runStage.mjs:871-876`, which re-derives from CURRENT `objectsToCreate` every resume — v2 is
   structurally immune to this failure; v3 has no equivalent guard.
3. **BCIN-8194's frozen manifest is provably CURRENT, and its objects store is provably OLD.**
   The manifest's `plan_sha256` byte-matches today's `context/qa_plan_input.md`; all 40 campaign
   `scenario_titles` match 1:1 and uniquely against a fresh `parseQaPlan`; the manifest's 12-dimension
   vocabulary is an EXACT set match with the plan's 12 `Iterates:` dimensions. The stale bindings
   reference an older revision entirely — e.g. today's `scenario-02` is `subscribe-to-email-privilege`,
   while the stale binding for `scenario-02` names `email-delivery-on-trigger`/`MBX_TwoRecipients`.
   **Stage 2 was never re-run after the plan's last refine.**
4. **Synthetic fresh-run probe confirmed the mechanism end-to-end**: fresh bindings resolve
   `in_scope: true`; a deliberately-injected stale binding resolves `in_scope: false`.

Consequence for the fix: the original plan's two candidate options (manifest schema change carrying
object references / reconcile at manifest-regen time) are **both unnecessary**. The join is
recoverable inside `skills/qa-browser-test` alone via a `parseQaPlan` title→id crosswalk, once
freshness is enforced.

## Deviations

Both recorded in the plan doc itself (commit `8e5d975`, "Implementation findings" section) so they
survive independently of this file.

1. **Phase 3a NOT implemented — ~~the plan's premise has no join key~~ SUPERSEDED 2026-07-27.**
   The observations below are all still true of BCIN-8194's on-disk artifacts, but the *conclusion*
   drawn from them ("there is no join key") was **wrong**. See "Phase 3a re-investigation" below for
   what is actually happening and what to implement instead. Original observations, unchanged:
   - The manifest's only object vocabulary is the **logical** `fixture`/`fixture_name` — 5 capability
     classes (`DOC_Subscribable`, `DSH_SnapshotCapable`, `RPT_Subscribable`, `SUB_EmailBursting`,
     `SUB_MigratedSnapshot`).
   - `objects_to_create` holds 21 **concrete** names (`DSH_GrossRevenue`, `CLI_BIWeb`,
     `SUB_SnapshotByFormat`, `USR_FullPrivilege`, …). The sets are **disjoint**; each concrete name
     occurs **0 times** anywhere in the manifest.
   - Objects join to work via `scenarios: ["scenario-068", …]`; those ids also occur **0 times** in
     the manifest. The only `scenario-NN` strings there are 4 free-text `reset_strategy.evidence_ref`
     values in a different 2-digit numbering scheme.

   A name-keyed reconcile would mark **all 21** objects `out_of_scope` and Stage 5 would dispatch
   nothing — the exact opposite of the intent. (Still true: a *name*-keyed reconcile is wrong. The
   error was concluding no join key exists at all.)

2. **Verification row 1a's arithmetic contradicts the plan's own predicate.** Row 1a asserts "the 5
   Android/iOS units block". Under same-fixture-AND-same-unit-surface, an `Android-Subscription`
   origin cannot block an `iOS-Subscription` unit — the plan's prose says exactly this for the canary
   row while its A1 table says the opposite. Shipped behavior is **2 blocked / 7 recovered** (4
   Library + 3 iOS incl. the cross-surface canary). This converges on the same end state as A3: the
   iOS masters get dispatched and discover their own fixture failure with their own evidence instead
   of inheriting Android's.

3. **`knowledge_save` ordering bug, caught and fixed mid-session.** My first Phase 1c wiring put the
   new usability assertion *before* the idempotent-resume check, so a legitimately **finalized**
   strategy-test run (deliberately no longer `active`) got skipped instead of marked completed.
   `runStageKnowledgeSave.test.mjs` caught it. The idempotency check now runs first, using the
   non-throwing `resolveStrategyTestRunDir`. Do not reorder these.

## Gotchas & landmines

- **BCIN-8194's run is CLOSED.** Never `--resume` it and never edit
  `output/qa-browser-test/BCIN-8194/task.json` — its `execution`/`final_report` stages are hand-set to
  "completed" out of sequence, so a resume reports every stage done and then throws. All verification
  in this session used fixtures and synthetic runs only.
- **Never re-create BCIN-8194's Stage 5 objects.** All 17 are live MSTR objects on
  `tec-l-1183620.labs.microstrategy.com`. `SUB_SnapshotByFormat` was deliberately mutated
  Snapshot→Email; that is permanent and intentional — do not "restore" it.
- **`bcin8194Compat.e2e.test.mjs` and `skillMdLineCount.test.mjs`'s original failures are fixed**
  (PRs #412, #420) — do not expect them anymore. **Current pre-existing failures are 2, in
  `lib/tests/qaSkillDocumentationDiagrams.test.mjs`**, unrelated to qa-browser-test/BCIN-8194:
  root-caused to commit `9a2e1b2b` ("docs: rewrite the QA-skill enhancement report as a traced PR
  causality record"), a separate `qa-skill-enhancements-docs` workstream that landed directly on
  main and never updated this test's expectations for `docs/recent-qa-skill-enhancements.html`. Do
  not fix here without confirming ownership of that doc and whether another session is already
  mid-edit on it.
- **This machine runs many concurrent worktree sessions.** A test can time out under load from a
  *different* session's vitest process with zero relation to your own changes — confirmed live via
  `ps aux | grep vitest` during Phase 4 verification (a `qa-plan-orchestrator` digest-gate test
  timed out because another session's process was running the exact same test files
  concurrently). Check `ps aux` before concluding a timeout is a real regression.
- **`collectRunUsage`'s return shape changed** (Phase 4a) from `{source, tokens} | null` to
  `{runLevel: {source, tokens} | null, perStage: [...]}`. Module-private to `costRecordingCli.mjs`
  (not exported) — safe today, but check for this if it's ever exported.
- **Adding a stage-boundary binding assertion breaks any fixture using a fake `strategy_test_run_dir`.**
  ~90 such fixtures existed. Use `skills/qa-browser-test/scripts/test/helpers/strategyTestRun.mjs`
  (`seedStrategyTestRun(dir)`) to seed a real active run rather than weakening the assertion.
- **Journal events gained an `attempt` field.** Anything deep-equalling a v3 journal event needs it.
  Absent `attempt` reads as 1; derived (propagated) events are 0 **by design** — that is what makes a
  false block correctable.
- **`checkAmplificationGates` now returns `{ok, failures, waived}`** (was `{ok, failures}`), and takes
  an optional second waiver argument. Unknown gate ids are inert in the pure function on purpose —
  loud validation lives at the CLI boundary (`gateWaiver.mjs`'s `assertKnownGate`).
- Run any skill's `run.sh` from the **main repo**, not a worktree — `run_dir()` derives paths from the
  script's own location.

## Next command to run

Establish the baseline BEFORE touching anything (expected: **2 failed**, both pre-existing in
`lib/tests/qaSkillDocumentationDiagrams.test.mjs` — see Gotchas):

```
npx vitest run skills/qa-browser-test lib
```

Then implement `plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md` step 1, TDD —
failing test first in `skills/qa-browser-test/scripts/test/object-provisioning/classifierPromotion.test.mjs`.
