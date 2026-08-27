# Plan: Close already-fixed GitHub issues and finish the remaining four

## Context (required)

Six open issues on `xuyin_mstr/qa-skills` as of 2026-08-27, checked against `main` `170f0f72` (`VERSION` `0.17.1.28`).

| # | Title | Verdict on HEAD | Action |
|---|---|---|---|
| [712](https://github.com/xuyin_mstr/qa-skills/issues/712) | Phase 7 still displays paused after `runPhase.mjs` wiki recovery | Already fixed in [#753](https://github.com/xuyin_mstr/qa-skills/pull/753) | Close |
| [540](https://github.com/xuyin_mstr/qa-skills/issues/540) | "mode off never reads the sidecar" test name (was PR #455) | Coverage question already resolved by #455 | Close; optional rename rides Stage 1 |
| [785](https://github.com/xuyin_mstr/qa-skills/issues/785) | `npm test` red: four independent defects | Claims 1–3 already fixed; **claim 4 still red** | Keep; Stage 1 |
| [539](https://github.com/xuyin_mstr/qa-skills/issues/539) | Keep fix A1 inside `runFinalReport`? (was PR #452) | Code already in the recommended keep state | Close as keep after this plan is approved |
| [541](https://github.com/xuyin_mstr/qa-skills/issues/541) | Remove `--object-result-path`? (one-way door; was PR #461) | Still parsed, still unread | Stage 2 |
| [546](https://github.com/xuyin_mstr/qa-skills/issues/546) | Spawn gates accept a bound below the measured class | 19 node-class files still hardcode 5k/10k; gate hole still open | Stages 3–4 |

**Already-fixed evidence (do not re-fix):**

- **#712.** `runPhase.mjs:43-50` calls `closeOpenPhaseCost` after successful `dispatchPhase` and skips it on `OrchestratorSpawnSignal`. Helper: `skills/qa-plan-orchestrator/scripts/lib/cost/closeOpenPhaseCost.mjs`. Pin: `skills/qa-plan-orchestrator/scripts/test/runPhase.costRecovery.test.mjs`. Display still prefers cost (`lib/run-trace/completeness.mjs:115-125`); that is now correct because recovery writes the matching cost `end`.
- **#785.1.** `vitest.config.js:20` excludes the CDT Playwright spec. Pinned by `skills/qa-plan-orchestrator/scripts/test/skillGovernance/rootVitestPolicy.test.mjs`.
- **#785.2.** `npx vitest run` of `dispatchBatch` / `prepBatch` / `commitBatch` on this SHA: **84/84 pass**. Cause was test dotenv leaking primary `.env` into `mergeConfig`; isolation now sets `QA_SKILLS_MAIN_ROOT` / `QA_SKILLS_HOME` to an empty temp.
- **#785.3.** Same SHA: successor + authority **26/26 pass**. Historical range is pinned (`successor.test.mjs:174-181`); macOS temp `nlink` omit lives in `stageTrust/fs.mjs:45-54`.
- **#540 coverage.** Discriminator tests in `manifestGenerationOrdering.test.mjs:286-322` still use `{ this is not json`. Production still returns before `readJson` when mode is `off` (`manifestV3Dispatch.mjs:22-25`).

**Still red today:**

```
bats tests/bash/agents-skill-links.bats
# not ok 1 .agents/skills contains exactly the approved skill links
```

`.agents/skills/qa-wdio-author` → `../../skills/qa-wdio-author` exists (20 links). `EXPECTED_SKILLS` in `tests/bash/agents-skill-links.bats:5-25` lists 19 names and omits it. `npm test` is `./test-all.sh`, which runs `bats tests/bash/*.bats`. Local branch `codex/link-qa-wdio-author-skills` added the symlink, not the allowlist.

**#546 remaining node-class 5k/10k literals** (original 20 minus `showStatusCheckResults.test.mjs`, which already imports `NODE_TIMEOUT_MS`; minus `orchestratorBridge.test.mjs` which is `waitForAgentCompletion`; minus `run-sh.test.mjs` which is bash):

- QBT: `atomicUnitCommitCheckCli.smoke.test.mjs`, `runStageReconcileCli.test.mjs`, `runStageUpdateMeta.test.mjs`, `runStageResumeBreakingChange.test.mjs`, `unit-commit/runStageMarkDispatched.test.mjs`, `coverage-contract/v3AdminCli.test.mjs`, `coverage-contract/v3StaggeredSlotFill.test.mjs`, `environment/envParserCli.test.mjs`, `initEnvsSchema.test.mjs`, `trace/runReportCli.test.mjs`, `run-context/showStatus.test.mjs`
- QPO: `fixtureGeneration/checkFixtureStaleness.test.mjs`, `runPhaseCli.smoke.test.mjs` (includes `timeout: 5_000`), `benchmarks/qa-plan-v2/test/coverageRepair.cli.test.mjs`
- strategy-knowledge: `cmd-compile.target.test.mjs`, `cmd-list.crossFunctionalCount.test.mjs`, `cmd-retrieve.requiresValue.test.mjs`, `cmd-retrieve.test.mjs`
- Extra on the same hole: `tools/knowledge-dashboard/test/server.test.mjs` (`5_000` on `process.execPath`)

`NODE_TIMEOUT_MS` is `20000` (`test-support/childTimeouts.mjs:105`). Both gates still only ask whether a numeric timeout exists (`lib/spawnTimeoutBudget.mjs`, `lib/spawnBudget/unboundedExec.mjs`). `lib/tests/unbounded-exec.unit.test.mjs:15-16` still accepts `timeout: 4000`.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| #539 fix A1 in `runFinalReport` | **Keep.** Close the issue as ratified keep. Zero code. The tally still calls `resolvePlannedScenarios` (`finalReportScenarios.mjs:155-165`) so adding a skip to `shouldReconcileOnEntry` cannot silently restore the 244-vs-190 undercount. | Delete the call site + three pinning tests | Low to delete, high if a later skip-list change restores the undercount with no test. |
| #541 `--object-result-path` | **Remove via `cliRemovedFlags`** (loud exit 2), same shape as `--findings-count`. In-repo blast radius is still zero: one writer in `cliFlagTable.mjs:32-36`, one parse test (`cliArgs.test.mjs` C14), no readers, absent from usage / `SKILL.md` / `cli-flags.md`. JSON field `object_result_path` is a different thing and stays. | Silent drop, or keep parsed-and-dead | Medium. Loud removal is a one-way CLI contract; silent ignore is reversible but teaches callers the flag still works. |
| #546 order | **Sweep guessed bounds first (Stage 3), then close the gate hole (Stage 4).** A class-matching gate landed before the sweep would fail the 19 files at once. | Gate first, then sweep | Low if the gate is feature-flagged; high if it is not — the whole suite goes red. |
| #546 class inference | Infer **child class from the callee**, not from `SPAWN_CALL_ATTEMPTS` (that table is call family). `process.execPath` / `'node'` → must be `>= NODE_TIMEOUT_MS`. `'bash'` → must be `>= BASH_TIMEOUT_MS`. Anything else: keep today's "a number exists" rule. Do not invent a heuristic for `git` / Playwright waits / `waitForAgentCompletion`. | Require every timeout to be the imported class constant (reject even `NODE_TIMEOUT_MS + 5000`) | Medium. A wrong class guess recreates the flake class as false reds. Callee-only inference is reversible by expanding the map. |
| #540 stale name | Close the issue; **optionally rename** in Stage 1 so the leftover does not spawn a new ticket. | Leave the misleading name | Zero. Test-only. |

## Assumptions & open questions (required)

- The user (`xuyin_mstr`) is the owner for the two product decisions (#539 keep, #541 loud-remove). Approving this plan ratifies both.
- No in-repo caller passes `--object-result-path`. No out-of-repo audit will be done; the loud exit 2 is the discovery mechanism.
- Stage 3 is not a codemod. Each file must re-check spawn-budget arithmetic after `10000` → `NODE_TIMEOUT_MS`, because `sum(timeout × attempts × retries) + 5000` can then exceed the vitest budget. That is the #546 "each file needs its own budget pre-check" constraint.
- Local consts such as `PER_SPAWN_TIMEOUT = 10_000` on `process.execPath` (QPO `cliMatrix.*`) are the same defect. Stage 3 includes them when the callee is node-class. `KNOWLEDGE_DASHBOARD_CHILD_TIMEOUT_MS = 5_000` in `journeyJournal.test.mjs` has an in-file measurement (344 ms) — treat as a **named exception** in Stage 4, not a silent miss.
- Bash-class `timeout: 10000` sites (`run-sh.test.mjs`, `qa-artifact-map` `run.help.test.mjs`, CDT `cli.test.mjs`, …) are **out of this batch**. They are below `BASH_TIMEOUT_MS = 60000` but were not the measured flake that filed #546.
- `authority.test.mjs` still binds `CANONICAL_REPOSITORY_ROOT` (`/Users/xuyin/Documents/Repository/qa-skills`). A later omit-list drift can go red again; that is a new bug, not #785 claim 3.
- No blocking open question remains once this plan is approved.

## Out of scope (required)

- Re-fixing #712 / #785 claims 1–3 / #540 coverage.
- Changing `displayStageAttempts` to prefer a later trace close when cost is open-without-end (suggested direction 2 on #712). Recovery now writes cost `end`; stale pre-#753 trees need a re-run, not a display rewrite.
- Sweeping bash-class guessed bounds.
- Teaching the gate to classify `git`, Playwright `{ timeout }`, or `waitForAgentCompletion`.
- Splitting #785 into a new issue (keep the original URL; Stage 6 of qa-wdio-author generic-v2 pointed here).
- Full `npm test` as a Stage 1 close criterion beyond bash skill-link + isolation (the remaining red is the bats allowlist; Stage 3/4 own their own targeted vitest).

---

## Stages (required for multi-stage work)

**Integration branch:** `issues-triage/open-batch` — long-lived; worktree survives every stage.
Stage sub-branches are `issues-triage/open-batch-s1`, `-s2`, `-s3`, `-s4`. Each is PR'd into the integration branch and closed with `/stage-done`. The integration branch PRs to `main` once at the end.

On plan approval, before Stage 1 code: close **#539** with a "ratified keep" comment (zero code).

### Stage 1 — Green the bats skill-link allowlist (#785)

**Milestone:** `bats tests/bash/agents-skill-links.bats` is 3/3 pass on `main`-equivalent, because `EXPECTED_SKILLS` includes `qa-wdio-author` and the `.agents/skills/qa-wdio-author` link is a repo-relative symlink to `../../skills/qa-wdio-author` with `SKILL.md`.

**Branch:** `issues-triage/open-batch-s1`

**Files touched:** `tests/bash/agents-skill-links.bats`; optionally `skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs` (rename the stale #540 case and point at the discriminator tests).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Skill-link allowlist matches `.agents/skills` | `bats tests/bash/agents-skill-links.bats` | exit 0, `3 passed` |
| A2 | Optional rename still pins mode-off | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/manifestGenerationOrdering.test.mjs` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Allowlist vs directory | `diff <(find .agents/skills -mindepth 1 -maxdepth 1 -exec basename {} \; \| sort) <(printf '%s\n' …EXPECTED_SKILLS… \| sort)` | Empty diff; `qa-wdio-author` on both sides | `docs/superpowers/plans/evidence/github-issues-triage/s1/E1-allowlist.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `EXPECTED_SKILLS` includes `qa-wdio-author` | A1, E1 |
| The link is the approved symlink shape | A1 (tests 2–3) |
| Optional #540 rename does not drop coverage | A2 |

### Stage 2 — Loud-remove `--object-result-path` (#541)

**Milestone:** Passing `--object-result-path` to `runStage.mjs` exits 2 with an operator message that the flag was removed; `parseArgs` no longer writes `objectResultPath`; `object_result_path` JSON field is unchanged.

**Branch:** `issues-triage/open-batch-s2`

**Files touched:** `skills/qa-browser-test/scripts/lib/pipeline/cliRemovedFlags.mjs`, `cliFlagTable.mjs`, `scripts/test/pipeline/cliArgs.test.mjs`, and the existing removed-flag process-boundary test (same family as `--findings-count` in `runStageWriteObjectMeta.test.mjs`). Add a one-line note to `skills/qa-browser-test/reference/cli-flags.md` if that file is the operator index; do not add the flag to `SKILL.md`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parser no longer accepts the flag as a live option | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/cliArgs.test.mjs` | exit 0; C14 replaced by an exit-2 / removed-flag assertion |
| A2 | Process boundary is loud exit 2 | `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs` (or the sibling that already pins `--findings-count`) | exit 0; new case for `--object-result-path` expects status 2 and a "removed" message |
| A3 | JSON field `object_result_path` still exists | `rg -n "object_result_path" skills/qa-browser-test/scripts/lib --glob '*.mjs'` | hits remain in `legacyMeta.mjs` / `zeroFindingsPrompt.mjs`; no `opts.objectResultPath` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Operator message | `node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs write-object-meta /tmp/x --object-result-path /p.json ; echo EXIT:$?` | stderr names the flag as removed (per-unit / `cliRemovedFlags` wording), `EXIT:2` | `docs/superpowers/plans/evidence/github-issues-triage/s2/E1-removed-flag.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Flag is no longer a live parse target | A1 |
| Callers still passing it get exit 2, not a silent ignore | A2, E1 |
| `object_result_path` JSON field is untouched | A3 |

### Stage 3 — Replace guessed node-class bounds with `NODE_TIMEOUT_MS` (#546 sweep)

**Milestone:** Every remaining node-class spawn listed in Context (the 19 files plus QPO `cliMatrix.*` `PER_SPAWN_TIMEOUT = 10_000` sites) either imports `NODE_TIMEOUT_MS` from `test-support/childTimeouts.mjs` and uses it as `timeout`, or is a documented in-file measured exception. Spawn-budget arithmetic still holds after the raise.

**Branch:** `issues-triage/open-batch-s3`

**Files touched:** the node-class list in Context; any vitest `it(..., { timeout: … })` / `describe` budgets that invert once 10000 becomes 20000; do **not** edit `lib/tests/unbounded-exec.unit.test.mjs` fixtures in this stage.

**Recipe (per file, TDD):**

1. Import `NODE_TIMEOUT_MS`.
2. Replace `timeout: 10000` / `10_000` / `5000` / `5_000` / local `PER_SPAWN_TIMEOUT = 10_000` on `process.execPath` / `'node'` with `timeout: NODE_TIMEOUT_MS`.
3. Recompute `spawns × MAX_ATTEMPTS × NODE_TIMEOUT_MS + 5000` against the test's vitest budget. If the spawn-timeout-budget gate reports an inversion, raise **that test's** budget (or split the test). Do not raise the repo-wide `testTimeout: 35000` without measuring.
4. Run the file. Then re-run `npx vitest run lib/tests/spawn-timeout-budget.test.mjs lib/tests/unbounded-exec.test.mjs` so the sweep cannot land an inversion.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Sweep files have no leftover node-class 5k/10k on `execPath` | `rg -n "timeout:\\s*(5000\|10000\|5_000\|10_000)" skills/qa-browser-test/scripts/test skills/qa-plan-orchestrator/scripts/test skills/strategy-knowledge/scripts/test tools/knowledge-dashboard/test --glob '*.test.mjs'` then inspect remaining hits | No remaining hit whose callee is `process.execPath` / `'node'` except documented exceptions |
| A2 | Spawn gates still green | `npx vitest run lib/tests/spawn-timeout-budget.test.mjs lib/tests/unbounded-exec.test.mjs lib/tests/unbounded-exec.unit.test.mjs` | exit 0 |
| A3 | Touched QBT CLI smokes | `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommitCheckCli.smoke.test.mjs skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs skills/qa-browser-test/scripts/test/runStageResumeBreakingChange.test.mjs skills/qa-browser-test/scripts/test/unit-commit/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3AdminCli.test.mjs skills/qa-browser-test/scripts/test/environment/envParserCli.test.mjs skills/qa-browser-test/scripts/test/initEnvsSchema.test.mjs skills/qa-browser-test/scripts/test/trace/runReportCli.test.mjs skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs` | exit 0 |
| A4 | Touched QPO + strategy-knowledge + dashboard | `npx vitest run skills/qa-plan-orchestrator/scripts/test/fixtureGeneration/checkFixtureStaleness.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRepair.cli.test.mjs skills/strategy-knowledge/scripts/test/compile/cmd-compile.target.test.mjs skills/strategy-knowledge/scripts/test/retrieval/cmd-list.crossFunctionalCount.test.mjs skills/strategy-knowledge/scripts/test/retrieval/cmd-retrieve.requiresValue.test.mjs skills/strategy-knowledge/scripts/test/retrieval/cmd-retrieve.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | One representative file (`showStatus.test.mjs`) uses the class constant, not a guessed number | Open the file after the sweep | Every `spawnResilient`/`spawnSync` of `process.execPath` has `timeout: NODE_TIMEOUT_MS`; import from `test-support/childTimeouts.mjs` | `docs/superpowers/plans/evidence/github-issues-triage/s3/E1-showStatus-timeout.png` (or a quoted snippet) |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Guessed 5k/10k node-class bounds are gone from the listed files | A1, E1 |
| Raising the bound did not invert spawn-budget arithmetic | A2 |
| Touched tests still pass | A3, A4 |

### Stage 4 — Reject a bound below the measured class (#546 gate)

**Milestone:** A test file that spawns `process.execPath` (or `'node'`) with `timeout: 10000` is reported by the unbounded-exec / a sibling class-floor gate; importing `NODE_TIMEOUT_MS` stays clean; non-node callees with `timeout: 10000` are not reported by this new rule.

**Branch:** `issues-triage/open-batch-s4`

**Files touched:** new pure helper under `lib/spawnBudget/` (keep `unboundedExec.mjs` under 200 lines — do not cram class-floor into it if that blows the cap); `lib/tests/unbounded-exec.unit.test.mjs` or a sibling unit file; the repo walk in `lib/tests/unbounded-exec.test.mjs` (or sibling) so the gate actually runs in `npm test`. Possibly a small allowlist for the documented in-file measurement exception (`journeyJournal.test.mjs`).

**Design constraint (from #546 itself):** do not infer class from `SPAWN_CALL_ATTEMPTS`. Infer from callee:

- `process.execPath` or command `'node'` → floor `NODE_TIMEOUT_MS`
- command `'bash'` → floor `BASH_TIMEOUT_MS` (implement the node floor first; bash floor may be a follow-up if the walk shows no cheap wins)
- otherwise → no class floor (today's "number exists" rule)

A bound **below** the floor is a finding even when it is a numeric literal. A bound equal to or above the floor, or the imported class constant, is clean.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Unit: node child at 10000 is a finding | `npx vitest run lib/tests/unbounded-exec.unit.test.mjs` (or the new sibling) | exit 0; a fixture `spawnSync(process.execPath, ['s.mjs'], { timeout: 10000 })` is reported |
| A2 | Unit: imported `NODE_TIMEOUT_MS` is clean | same command | the existing imported-const fixture still has zero findings |
| A3 | Unit: `spawnSync('git', … { timeout: 4000 })` is still clean | same command | no class-floor finding (git is not in the callee map) |
| A4 | Repo walk is green on the swept tree | `npx vitest run lib/tests/unbounded-exec.test.mjs lib/tests/spawn-timeout-budget.test.mjs` | exit 0; 0 unexempted class-floor findings |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Finding message names the class and the floor | Read the new unit fixture assertion / gate `message` field | Message says the bound is below `NODE_TIMEOUT_MS` (20000), not merely "unbounded" | `docs/superpowers/plans/evidence/github-issues-triage/s4/E1-finding-message.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| A hand-picked 10000 on a node child fails the gate | A1, E1 |
| The measured class constant still passes | A2 |
| Non-node callees are not false-red | A3 |
| The swept repo is clean under the new rule | A4 |
