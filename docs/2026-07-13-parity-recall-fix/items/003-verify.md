Verdict: PASS

Subagent: sonnet
Source: live runner legs (real `runPhase.mjs` CLI entry point, SPAWN_BRIDGE=orchestrator, scratch run
dirs under this worktree's gitignored `output/qa-plan-orchestrator/`) + targeted vitest + bats.
Entry point exercised:
- `SPAWN_BRIDGE=orchestrator FQPO_EXHAUSTIVE_DRAFT=1 node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs {phase3,phase4a,phase4c} SMOKE-4C-ON <runDir>` (flag-ON leg)
- `SPAWN_BRIDGE=orchestrator node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs {phase3,phase4a} SMOKE-4C-OFF <runDir>` (flag-OFF leg, env unset)
- Same CLI against two more scratch dirs for the negative legs (failed-shard, poison-cache repair)
- `bats tests/bash/qa-plan-phase4c-gate.bats`
- `npx vitest run` against 19 targeted files from repo root

Verified at git HEAD `c6013110` (item 003's own ship commit) for the targeted-vitest baseline and all
live legs below; see Process note at the end for a concurrent session's activity observed later in
the session (commits `efe4bcdb`, `ca4fe726`), which does not change this verdict.

## Acceptance criteria

1. FQPO_EXHAUSTIVE_DRAFT resolves to a boolean at the I/O edge — `exhaustiveDraftEnv.test.mjs` 15/15
   green; live: phase3 with env=1 stamped `task.drafting_mode="exhaustive"`; phase3 with env unset
   stamped `task.drafting_mode="legacy"`.
2. Flag-OFF is a byte-for-byte no-op — `phaseDescriptions.byteIdentical.test.mjs` 17/17 green;
   `qa-plan-phase4c-gate.bats` 8/8 green (run.sh gate keys off the stamp, never live env, no 4c
   dispatch line references `FQPO_EXHAUSTIVE_DRAFT`); live OFF-leg: phase4a dispatched via a
   single-agent manifest (`.orch-phase4a-phase4a-manifest.json`, not the sharded
   `drafts/.orch-phase1-manifest.json`), and the dispatched prompt contained the verbatim
   `PRIORITY BUDGET: aim for ≤ 3 scenarios total (N = task.priority_budget.budget)...` directive; no
   `phase4a_shards` key was added to task.json.
3. Flag-ON suppresses the budget directive + roll-up/bare-sampling bans; Iterates/Applies-to grammar
   unchanged — live: `grep -c "PRIORITY BUDGET"` and `grep -iE "state a behavior ONCE|roll-up|bare-
   sampling"` on the ON-leg's shard prompt sidecar
   (`drafts/qa_plan_phase4a_shard_sorting_r1.md.prompt.txt`) both returned 0 matches; the same prompt
   rendered the ADR-0018 grammar verbatim (`- Applies to: <Surface-coordinate>/<mode>; …` /
   `- Iterates: <dimension-id> = <value>; <value>; …`).
4. Exhaustive value-only per-axis drafting, live count ≥ ledger-row-value count — live: assembled
   candidate draft `drafts/qa_plan_phase4a_r1.md` `countScenarioTags` = 4 ≥ ledger-row-value count
   (1 mapping-table row × 2 declared `metric-data-type-rows` spine values = 2).
5. 4a sharded by ledger section, ONE phase-level attempt regardless of shard count — live:
   `planPhase4aShards` split the 3-section ledger into shards
   `[scenario-mapping-table, sorting, errors]`; first dispatch wrote 3 distinct non-empty
   `output_file`s (`qa_plan_phase4a_shard_<slug>_r1.md`) in one manifest; after all 3 fragments were
   supplied and phase4a resumed, `task.phase4a_attempts` = 1 (not 3).
6. Shard fragments assemble mechanically; cross-shard collision disambiguated, JST deferred — live:
   the "sorting" and "errors" shards both authored a scenario titled "duplicate scenario title";
   resumed assembly renamed the later (errors) occurrence to "duplicate scenario title — errors",
   logged `{renames:[{from,to,shard:"errors"}]}` to
   `context/phase4a_assembly_log_SMOKE-4C-ON_r1.json`, and printed the rename to stderr;
   `phase4aShards.test.mjs` 19/19 + `scenarioBlockEngine.test.mjs` 7/7 green.
7. Merge/apply engine extracted from refine.mjs — `scenarioBlockEngine.test.mjs` 7/7 green (pure
   refactor; refine's own suite unaffected).
8. qa-compress agent contract + byte-identical mirror — `.github/agents/qa-compress.agent.md` and
   `.claude/agents/qa-compress.agent.md` are byte-identical (`diff` empty) and both NUL-byte-free
   (`tr -cd '\000' | wc -c` = 0); `qaCompressAgent.test.mjs` 4/4 green.
9. One group per call, non-empty output_file, group ids persisted to task — live: phase4c's first
   dispatch mechanically formed exactly ONE group (`g0`, members `["sort ascending — currency",
   "sort ascending — date"]`) — the two disambiguated "duplicate scenario title" scenarios did NOT
   group (content differs beyond the threshold); manifest showed `agentName:"qa-compress"`,
   `label:"phase4c-g0"`, distinct `output_file: compress_group_g0_r1.json`;
   `task.compress_groups` persisted `[{gid:"g0", members:[...]}]`; `phase4cWiring.test.mjs` 8/8 green.
10. Mechanical assembly + audit sidecar — live: wrote a simulated qa-compress disposition (merge,
    `Iterates` union, `new_applies_to` rewrite). Resume applied it: survivor's `Iterates:` line became
    `metric-data-type-rows = currency; date`, its `Applies to:` line became `Library-Report/grid;
    Library-Report/table` (new_applies_to rewrite confirmed live, fix-round-1 finding 5), the merged
    candidate's block was removed, and one audit row
    `{removed_title:"sort ascending — date", disposition:"merged-into",
    target_title:"sort ascending — currency", reason:"..."}` was written to
    `context/coverage_preservation_audit_phase4c_r1.json`; compressed draft written to
    `drafts/qa_plan_phase4c_r1.md`.
11. 4c post-conditions fail on unaudited disappearance — live: `PHASE_4C_COMPLETE`, exit 0
    (validateDraftCoveragePreservation / validateAuditSidecar / parse-lint / JST-preservation all
    passed against the properly-audited merge); `compressEngine.test.mjs` 22/22 green (covers the
    negative fixture: a value dropped from a survivor's Iterates line without an audit row fails).
12. Per-value proof preserved post-compress — vitest-proven per the spec's own parenthetical
    ("vitest — second headline assertion"); covered by the green `compressEngine.test.mjs` (22/22).
    Scoping note: my live leg's `coverage_spine.json` intentionally omitted `platform_matrix` so
    `validateSpineCoverage` (which needs a `mapping[id] -> title` from a
    `context/coverage_ledger_<F>.json` sidecar this smoke test does not author) was not exercised
    live — exercising it live would have required authoring a ledger-JSON mapping sidecar outside
    this task's scope; criterion 11's live pass plus the vitest fixture together cover the claim.
13. Budget is a post-compress diagnostic — live: `task.priority_budget_diagnostic =
    {candidate_count:4, compressed_count:3, band:"pass", budget:3,
    formula:"f = ledgerRows + spineDimensionValues (placeholder, §8.1)", computed_at:"..."}` written
    to task.json after phase4c; `priorityBudget.test.mjs` 8/8, `priorityBudget.validator.test.mjs`
    7/7, `runPhase.priorityBudgetPersisted.test.mjs` 2/2 all green.
14. Phase-6 band applies to the compressed count — live: `band:"pass"` computed from
    `compressed_count:3` vs `budget:3` (within the unchanged `OVER_BUDGET_RAIL`); validator behavior
    confirmed unchanged by `priorityBudget.validator.test.mjs` 7/7 green.
15. Lens demotion removed in the exhaustive path (flag-off retains legacy demotion) —
    `phase5aLensDemotion.test.mjs` 2/2 + `runPhase.phase5aLensAuditAdvisory.test.mjs` 2/2 green (the
    advisory test's captured stderr literally reads "advisory — priority budget reached, spec §3:
    lens gaps past budget are advice, not a forced add-scenario finding", proving the legacy-only
    demotion path is exactly where it is documented to be).
16. 5a inline duplicate-pair cap (unconditional, byte-identical below cap) —
    `phase5aDuplicateCap.test.mjs` 4/4 green.
17. Repo hygiene (pure functions, NUL-byte guard, tests in dedicated test dirs) — targeted vitest
    (19 files) green at HEAD c6013110; NUL-byte guard confirmed 0 on both qa-compress agent files.
18. ADR 0021 + CONTEXT.md glossary + SKILL.md phase table — `docs/adr/0021-generate-all-then-
    compress-pipeline-inversion.md` present; `adr0021.presence.test.mjs` 3/3 green; CONTEXT.md
    contains "Exhaustive draft", "Compress phase (4c)", "Compress disposition", and "Priority-budget
    diagnostic" glossary entries; SKILL.md's phase table has the 4c row (flag-gated, between 4a and
    4b).
19. Live BCIN-8337 acceptance — DEFERRED to item 005 per spec (§ Acceptance criteria, item 19: "the
    numbers are certified in Item 005's acceptance-run doc, not here").

## Negative tests

- Failed shard: empirically confirmed via the live CLI that a missing/empty shard output file under
  `SPAWN_BRIDGE=orchestrator` does NOT silently fold an empty section into the assembled draft — it
  is treated as "not yet ready" and the orchestrator correctly re-emits a dispatch manifest
  (`SPAWN_MANIFEST`, exit 0) rather than assembling. The genuine hard-error path
  (`validateShardResults` over an agent that reported `status:"failed"`) is reachable only through
  the orchestrator's own bookkeeping (never via a bare file write), so it was verified by directly
  invoking the real exported `validateShardResults()`: a synthetic
  `{agentId:"phase4a-shard-errors", status:"failed", error:"bridge timeout"}` result produced
  `PHASE_4A_SHARD_FAILED (shard "errors", agent phase4a-shard-errors): status=failed — bridge
  timeout"` — matching the merged `phase4aShards.test.mjs` fixture exactly.
- Poison-cache repair: live — corrupted `compress_group_g0_r1.json` to `"this is not json"` with
  `task.compress_groups` already persisted. First resume: threw `PHASE_4C_INVALID_DISPOSITION`
  (exit 1), archived the poison file to `compress_group_g0_r1.json.rejected-20260713_132806Z`
  (original gone), incremented `task.phase4c_attempts` to 1, and wrote
  `context/phase4c_round_feedback.md` naming the failure. Second resume: re-dispatched cleanly
  (`SPAWN_MANIFEST`, exit 0), no repeat of the error. Ceiling test: pre-loaded
  `task.phase4c_attempts = 5` and re-poisoned the file — the repair attempt correctly tripped
  `OrchestratorMaxAttemptsError` ("exceeded max attempts (5)"), confirming the repair loop is
  bounded, not infinite. `runPhase.poisonCacheRepair.test.mjs` (as it existed at HEAD c6013110)
  2/2 green, matching this live reproduction exactly.

## Failures

None against the 19 spec'd acceptance criteria (19 deferred, not failed, per spec).

## Process note (not a criterion; observed mid-session, does not change the verdict above)

This worktree/branch received live, concurrent activity from a separate session while this smoke
test was running: an independent second-pass `/code-review` on PR #328 landed
(`efe4bcdb`, verdict FAIL with 2 net-new latent-bug findings unrelated to this spec's 19 criteria —
recorded in `items/003-pr-review.md`), followed by a fix commit (`ca4fe726`, finding 1: `phase4c`
registered in three round-tracked-phase registries) and, by the time this doc was written, an
in-progress (uncommitted, red) TDD cycle for finding 2 (poison-cache repair's feedback channel is
wired to a file the re-dispatched prompt builders don't read — a real but separate observation, not
one of this spec's acceptance criteria). All vitest/live evidence above was captured against HEAD
`c6013110` (this item's own ship commit) before that concurrent activity began; none of it was
generated or modified by this verification task, which made no code changes and no pushes.
