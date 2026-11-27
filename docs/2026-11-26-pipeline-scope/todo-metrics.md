# Todo: task metrics everywhere, cost by feature, round and stage

Plan: [plan-metrics.md](plan-metrics.md). Every code task is TDD (RED → GREEN → refactor → commit), and each task's proof
(commands and results) is recorded under it when done. Evidence goes in `docs/2026-11-26-pipeline-scope/evidence/metrics/`.

## Phase 0: Baseline

- [x] **T0 Before-snapshot** (XS) · deps: —
  - Saves the numbers the later reconciliation and the records-only diff compare against.
  - Acceptance:
    - `status --json` of every function for the last 14 days → `evidence/metrics/t0-status-before.json`
    - the ledger audit (sessions per skill, priced, transcript on disk, shared sessions) → `evidence/metrics/t0-ledger-audit.json`
  - Verify: both files exist and the cost totals in them match the scorecard UI by hand for 2 functions
  - Proof: committed `evidence/metrics/t0-status-before.json` (`status --from 2026-11-12 --to 2026-11-26`, 2852 rows) and `t0-ledger-audit.json` (sessions per skill). Note: `cost.*:verify` is already `unavailable`, because defect-verify is adopted but has written no records. The UI hand check was not done; the JSON is the CLI's own output.
  - Files: `docs/…/evidence/metrics/*`

## Phase 1: defect-verify double-count fix (first)

- [x] **T1 Batch-safe run share for defect-verify records** (M) · deps: T0
  - A record's cost is its own browser subagent (matched by the `RUN_DIR` in the subagent task) plus the main-thread usage inside its own trace step windows. It is never the whole stamp window when another run folder stamps the same session. A shared session with no trace gives cost `unavailable` for that run.
  - Acceptance:
    - RED: a 3-run batch fixture (one session, 3 subagents, interleaved step windows) fails today, because each record claims the full window
    - GREEN: each record holds only its share, and a single-run session is unchanged (existing tests stay green)
    - a shared session with no trace → `llm_cost_usd: null`, `unavailable`
  - Verify: `npx vitest run skills/defect-verify`
  - Files: `skills/defect-verify/scripts/lib/verify/runShare.mjs` (new, pure), `taskMetrics.mjs`, `taskMetricsEnd.mjs`, `verify.mjs` (peers dep), `test/verify/runShare.test.mjs`
  - Proof:
    - RED: the batch test in `taskMetricsEnd.test.mjs` failed because the run was priced over the whole session window, and `runShare.test.mjs` could not import its module.
    - GREEN: `npx vitest run skills/defect-verify` passes, 28 files and 270 tests.
    - Subprocess `endBatch.test.mjs` (real transcript reading): run A = \$0.004, its own 1000 tokens. With the peers dep removed, the same test gets \$0.028, the whole 7000-token session: the 7× double count.
    - Added `sessionPeers.mjs` (I/O, no symlinks, skips `_pilot`) and its test.

- [x] **T2 `verify_batch` record takes the remainder** (M) · deps: T1
  - Main-thread usage outside every batch run's step windows goes to one verdictless `verify_batch` record in the first run folder (earliest start). It is recomputed on every `end`, so the result does not depend on which `end` runs last.
  - Acceptance:
    - `verify_batch` added to `VERDICTLESS_TASK_TYPES`
    - fixture: the N run records plus `verify_batch` = the session total within `SUM_TOLERANCE`
    - a second `end` on another batch run rewrites the same batch record (`versions/` keeps the old one)
  - Verify: `npx vitest run skills/defect-verify lib/task-metrics`
  - Files: `lib/task-metrics/schema.mjs`, `skills/defect-verify/scripts/lib/verify/batchRecord.mjs` (new), `taskMetricsEnd.mjs`, tests
  - Proof:
    - RED: 3 failing (the validator rejected a null verdict on `verify_batch`; no batch record; e2e), and `batchRecord.test.mjs` could not import its module.
    - GREEN: `npx vitest run skills/defect-verify lib/task-metrics lib/tests/spawn-timeout-budget.test.mjs lib/tests/unbounded-exec.test.mjs` passes, 40 files and 404 tests.
    - e2e (real transcript reading): A \$0.004 + B \$0.008 + batch \$0.016 = the 7000-token session, to 12 decimal places.
    - The batch record is the same whichever run's `end` writes it.
    - Subagents that name no run, or name a run with no trace, go to the batch record, so the total still holds.
    - Also fixed the T1 e2e test's missing child timeout (`NODE_TIMEOUT_MS`, test budget 2×+5 s), which tripped the unbounded-exec and spawn-budget guards at the T1 commit.

### Checkpoint A
- [x] Focused suites green: `npx vitest run lib skills/defect-verify skills/automation-review skills/harness-scorecard` → 1001 files and 12216 tests, 2 failures:
  - the spawn budget guard, fixed in T2;
  - `lib/credential-store/tests/storeIo.test.mjs` "envPathOf honours QA_SKILLS_MAIN_ROOT", which expects `/tmp/x/.env` and gets `/private/tmp/x/.env` (macOS realpath). It is pre-existing and unrelated: `lib/credential-store` is untouched on this branch.
- [ ] ~~`end` against a temp copy of BCIN-10936~~ **gap:** its session transcript no longer exists (0 of the 17 defect-verify transcripts remain), so a live re-pricing cannot run. It is replaced by the subprocess `endBatch.test.mjs`, which reads a real transcript file through `verify.mjs end`.
- [ ] Review with the owner (the fix is live for the next batch).

## Phase 2: Contract extensions (`lib/task-metrics`)

- [x] **T3 Optional `steps` with `phase` and `status`** (S) · deps: T2
  - Validator support for `steps` (C1).
  - Acceptance:
    - bad group, negative value, unknown key and bad status are rejected
    - the sum rule holds, and a null record cost requires null step costs
    - every existing fixture still validates
  - Verify: `npx vitest run lib/task-metrics`
  - Files: `schema.mjs`, `checks.mjs`, `validate.mjs`, `tests/steps.test.mjs`
  - Proof:
    - RED: 8 failing (the steps tests and the schema keys).
    - GREEN: `npx vitest run lib/task-metrics` passes, 128 tests.
    - The automation-review, defect-verify and scorecard reader suites and the adoption guard are still green.
    - The rules are in a new `stepRules.mjs`; `checks.mjs` needed no change.

- [x] **T4 `backfill` source, attempt `cost_source`, `shared_session`** (S) · deps: T3
  - C1 cost-source rules.
  - Acceptance:
    - `backfill` requires `context.backfill_from`
    - `costSourceOf(attempts)` follows the precedence (`unavailable` > `reported` > `backfill` > `transcript`), and the validator checks it
    - `shared_session` is verdictless and requires `shared_runs` and `shared_run_count`
  - Verify: `npx vitest run lib/task-metrics`
  - Files: `schema.mjs`, `attempts.mjs`, `checks.mjs`, tests
  - Proof:
    - RED: the new test file could not import `costSource.mjs`, and the schema test failed.
    - GREEN: `lib/task-metrics` passes, 135 tests. With automation-review, defect-verify, the scorecard readers and the guard: 448 files, 5215 tests.
    - One existing test's expected message changed, because it lists the cost sources.
    - New modules: `costSource.mjs` (`costSourceOf`, exported from the index) and `sourceRules.mjs`.

- [x] **T5 Human effort log and CLI** (M) · deps: T3
  - C2: `cli/effort.mjs` appends to `metrics/human-effort.jsonl`. `effortOf` sums the entries, and `gateSecondsOf` gives the gate clock.
  - Acceptance:
    - minutes 0–1440, slug activity, scrubbed note ≤ 300 characters, and a note that looks like a secret is refused
    - exit 2 on bad input; the CLI never writes outside `<run-dir>/metrics/`
    - `effortOf` filters by round, and `gateSecondsOf` sums the gate windows
  - Verify: `npx vitest run lib/task-metrics` plus a subprocess smoke test
  - Files: `lib/task-metrics/effort.mjs`, `effortIo.mjs`, `cli/effort.mjs`, `index.mjs`, `tests/effort*.test.mjs`
  - Proof:
    - RED: the two new test files could not import their modules.
    - GREEN: `lib/task-metrics` passes, 147 tests, and `lib/tests` (the repo guards) is green.
    - A note that looks like a secret is refused outright, not scrubbed and stored: a simpler and stricter reading of C2.
    - Symlinks are refused, a missing run folder is refused, and the subprocess smoke test passes.

- [x] **T6 Own-session cost helper** (M) · deps: T3
  - C3: `ownSessionsOf` (receipts), `costWindows`, `stepsOf` (stage split, subagent to its stage, `(between steps)`), and the window cut for overlapping windows.
  - Acceptance:
    - overlapping run windows are cut at the later start, and no entry is counted twice (property test over random windows)
    - Codex or a missing transcript → `unavailable`
  - Verify: `npx vitest run lib/task-metrics`
  - Files: `lib/task-metrics/ownCost.mjs`, `ownCostIo.mjs`, `index.mjs`, tests
  - Proof:
    - RED: the two new test files could not import their modules.
    - GREEN: `lib/task-metrics` passes, 154 tests. These include a 50-round seeded random test showing that `partitionByWindows` never drops an entry or counts one twice.
    - The helper reuses `windowIndexFor` (the latest-opened window wins) and `parseActiveIntervals` for AI seconds.
    - `costSession` is unchanged; `readSessionUsage` is the reader used for the split.
    - Codex sessions are unavailable through `readSessionUsage` returning `transcriptFound: false`; the callers map that.

- [x] **T7 defect-verify uses the shared helper (refactor)** (S) · deps: T1, T6
  - Moves T1's window logic into `ownCost.mjs`.
  - Acceptance:
    - the T1 and T2 tests are unchanged and green
    - `runShare.mjs` is reduced to the batch-specific matching only
  - Verify: `npx vitest run skills/defect-verify lib/task-metrics`
  - Files: `runShare.mjs`, `taskMetricsEnd.mjs`
  - Proof:
    - `partitionMain` now delegates to `lib/task-metrics` `partitionByWindows`; its own window-owner code is deleted.
    - The T1 and T2 tests are unchanged and green: `npx vitest run skills/defect-verify lib/task-metrics` passes, 44 files and 430 tests.
    - The tie rule is now `windowIndexFor`'s: two windows opening at the same instant go to the later-listed one. No test covered a tie before.
    - `taskMetricsEnd.mjs` needed no change.

- [x] **T8 AGENTS.md rule 7 and the adoption guard** (XS) · deps: T5
  - Rule 7 adds: the scorecard never reads session logs, every task skill records effort, and `steps` holds the detail. The guard also checks that the Metrics section names `cli/effort.mjs`.
  - Acceptance:
    - the guard passes for the two adopted skills
  - Verify: `npx vitest run lib/tests/taskMetricsAdoption.test.mjs`
  - Files: `AGENTS.md`, `lib/tests/taskMetricsAdoption.test.mjs`
  - Proof:
    - RED: the guard failed on the AGENTS.md wording.
    - GREEN: `lib/tests` passes, 50 files and 649 tests (2 skipped: the per-skill effort checks, while `RECORDS_EFFORT` is empty).
    - The effort check is per skill (`RECORDS_EFFORT`) rather than for every adopted skill. automation-review's owner stops are outside this change, and defect-verify joins in T12.

### Checkpoint B
- [x] `npx vitest run lib skills/defect-verify skills/automation-review skills/harness-scorecard`: 1007 files, 12250 passed, 2 skipped, 1 failed. The failure is the known, unrelated `lib/credential-store` `/private/tmp` realpath test (see Checkpoint A).
- [x] Every existing record on disk validates: 167 of 167 under the primary checkout's `output/**/metrics` (versions excluded), checked with a scratch script over `validateTaskMetrics`.

## Phase 3: defect-verify detail

- [x] **T9 Stage steps and stage facts** (M) · deps: T7
  - V1: one step per trace stage with `phase` (Jira read, Build inclusion, Case plan, Case verify, Verdict, Comment post, Apply) and `status`. The context facts come from `inclusion.json`, `cases.json`, `results.json`, `comment-receipt.json` and `apply.json`.
  - Acceptance:
    - a full-run fixture gives 9 steps and 7 phases, and the step costs sum to the total
    - every fact is null when its file is absent, never guessed
  - Verify: `npx vitest run skills/defect-verify`
  - Files: `lib/verify/stageFacts.mjs` (new), `taskMetrics.mjs`, `taskMetricsEnd.mjs`, tests
  - Proof (implementer subagent; reviewed and re-run by the coordinator):
    - RED: 9 failing tests, and 3 test files could not import their modules.
    - GREEN: `npx vitest run skills/defect-verify lib/task-metrics lib/tests` passes, 97 files and 1111 tests (2 skipped).
    - New modules: `runUsage.mjs` (one usage set feeds both the attempts and the steps, so their totals agree by construction), `runSteps.mjs` (phases, groups) and `stageFacts.mjs`.
    - `costSession` is no longer called by defect-verify: a single run prices its session usage clipped to the stamp window. That is the same entries costSession(since/until) priced, so the old test values are unchanged.
    - Not recorded: `env_slot` and `env_status`. `run.sh envs` prints them and never saves them, and `context.env` keeps `inclusion.target.env`.
    - Read-only check on BCIN-10936: 4 cases planned, approved and passed; 5 screenshots; label applied; transition closed. Its cost is unavailable because the transcript is gone.

- [x] **T10 `SKIPPED` and pilot `defect_assessment` records** (M) · deps: T9
  - V3: a skipped run writes a record. `pilot check` writes one record per sampled key plus a `verify_batch` record for the orchestrator.
  - Acceptance:
    - inclusion `AWAIT_ENV_UPGRADE` → `agent_verdict: SKIPPED`, with `skip_reason`
    - pilot: N assessment records + 1 batch record = the session total
  - Verify: `npx vitest run skills/defect-verify`
  - Files: `taskMetrics.mjs`, `taskMetricsEnd.mjs`, `lib/pilot/cli.mjs`, `lib/pilot/metrics.mjs` (new), tests
  - Proof (implementer subagent; reviewed and re-run by the coordinator):
    - RED: 12 failing tests, and 2 test files could not import their modules.
    - GREEN: `npx vitest run skills/defect-verify lib/task-metrics lib/run-trace lib/tests` passes, 169 files and 2464 tests (2 skipped).
    - `pilot sample` and `pilot check` now stamp the session, so pilot cost can be priced.
    - Subagents are matched to keys by whole token through a new `namedInFirstMessage` (lib/run-trace/usage/assistantUsage.mjs), which returns only the matched keys.
    - Pilot modules are `pilotMetrics.mjs` and `pilotMetricsEnd.mjs`, not the planned `metrics.mjs`.
    - SKILL.md documentation of SKIPPED and pilot records is deferred to T12, together with the version bump.

- [x] **T11 Step order gate, `run.sh comment`, gap warnings** (M) · deps: T9
  - V4.
  - Acceptance:
    - `step comment|apply open` before `approve-verdict` closes, and `browser-confirm` before `approve-cases`, exit 2
    - `run.sh comment` records the `comment` step and saves `comment-receipt.json` (`--dry-run` sends nothing)
    - `end` sets `trace_complete` and `stages_missing`, and warns when an artifact exists without its stage
  - Verify: `npx vitest run skills/defect-verify` plus subprocess tests
  - Files: `lib/verify/steps.mjs`, `lib/verify/cli.mjs`, `lib/verify/comment.mjs` (new), `runVerbs.mjs`, tests
  - Proof (implementer subagent, one follow-up; reviewed and re-run by the coordinator):
    - RED: 14 + 7 failing tests, and 3 test files could not import their modules.
    - GREEN: `npx vitest run skills/defect-verify lib/task-metrics lib/run-trace lib/tests` passes, 172 files and 2525 tests (2 skipped).
    - The gate also covers `apply --confirmed --run-dir` before any Jira call (coordinator decision; stricter than V4).
    - **Comment path (coordinator decision):** SKILL.md posts the rich HTML comment through the Atlassian MCP tool, which no script can call. So `comment --posted <id>` is a record-only mode, the default: after the gated `step comment open` and the MCP post, it saves `comment-receipt.json` and closes the step. `comment --payload <ADF>` posts through jira-cli `comment-jira.sh` as an alternative. The owner's HTML comment format is unchanged.
    - Gap facts `trace_complete` and `stages_missing` are added, and `end` warns about each artifact without its stage.

- [x] **T12 Effort at the gates and SKILL.md 3.3.0** (S) · deps: T5, T11
  - V5 and V6: the effort calls at `approve-cases` and `approve-verdict` (once on the batch record in batch mode), the batch subagent prompt with literal step lines, the `run.sh comment` step, and the Metrics section.
  - Acceptance:
    - the guard is green, and SKILL.md names the effort CLI and the stage list
    - the record carries `gate_wall_seconds` and the reported minutes (fixture)
  - Verify: `npx vitest run skills/defect-verify lib/tests`
  - Files: `skills/defect-verify/SKILL.md`, `taskMetricsEnd.mjs`, tests
  - Proof:
    - Code (implementer subagent): `runEffort.mjs`. Run records take the gate minutes and `gate_wall_seconds`; `verify_batch` takes the `--round batch` minutes (not the gate wall time, which would count the first run's gates twice).
    - RED: 7 failing tests, and 1 test file could not import its module.
    - Coordinator: rewrote SKILL.md to 3.3.0. It covers the order gate, the effort calls at both gates, the comment record-only flow with the REST alternative, a SKIPPED run still running `end`, batch mode (approve-cases recorded in every run folder, batch effort once with `--round batch`, literal step lines in the subagent prompt), and a new Metrics section.
    - Coordinator: added defect-verify to the guard's `RECORDS_EFFORT`.
    - GREEN: `npx vitest run skills/defect-verify lib/task-metrics lib/run-trace lib/tests` passes, 174 files and 2541 tests (1 skipped: automation-review's effort check).

### Checkpoint C
- [x] A temp copy of BCIN-10936 through the real `verify.mjs end` → `evidence/metrics/c-bcin-10936-record.json`:
  - verdict FIXED, harness 3.3.0, 4 cases planned, approved and passed, 5 screenshots, label applied, transition closed;
  - `trace_complete` 1, `stages_missing` 0;
  - `gate_wall_seconds` 966, equal to the cost report's "gate wait 16m 6s".
  - **Gap:** steps and cost are absent (`unavailable`) because the session transcript is gone. Steps priced from a real transcript are covered by the `endBatch` subprocess test and the 9-stage fixture.
- [x] A batch fixture sums to the session total (`taskMetricsEnd` and `endBatch` tests, pilot tests).
- [ ] Review with the owner.

## Phase 4: qa-test-plan (`plan-metrics`)

- [x] **T13 `pbt` stage; `--decision` and `--reason` on the owner-review close** (S) · deps: T5
  - Proof: done `2af171f0b`. The decision is an `owner-decision` step line (status ok plus `decision`); the close keeps `owner-minutes:<n>`. CLI 31 tests; wrapper effort r1/r2; smoke test with `--decision approved`.
  - The decision is stored as a second trace line after the close: a step record named `owner-decision` (status `ok`, `reason` = the `--reason` text) with an extra `decision` field, so the close record keeps `owner-minutes:<n>` for the existing readers (coordinator decision, 2026-11-26). `rejected` requires `--reason`. The minutes also go to the effort log (activity `plan-review`, round `r<k>`).
  - Acceptance:
    - `--decision` without `--close`, or `rejected` without `--reason`, exits 2
    - `pbt` is accepted as a stage
  - Verify: `npx vitest run skills/qa-test-plan lib/run-trace`
  - Files: `skills/qa-test-plan/scripts/lib/stages.mjs`, `stage.mjs`, `lib/run-trace/cli/stage.mjs`, tests

- [x] **T14 Round windows from the trace** (S) · deps: T13
  - Proof: done `9994ac57c`. 12 fixture tests; the real BCIN-6386-formal trace gives 1 closed round, minutes 1.
  - Pure `planRounds(traceRecords)` gives `[{ n, start, end, gate, stage, decision, minutes }]`.
  - Acceptance:
    - fixtures: one round; three review cycles plus the detailed stage; a session spanning two rounds; an open gate (no record)
  - Verify: `npx vitest run skills/qa-test-plan`
  - Files: `scripts/lib/metrics/rounds.mjs`, test

- [x] **T15 `plan_round` record with TLA+ and PBT time** (M) · deps: T6, T14
  - Proof: done `dbe9b30f8` plus fix `d739f7688` (a round with agent work outside every stamped session is unavailable, never $0; context.unstamped_activity).
  - The builder takes the steps from `stepsOf`, TLC `run.json` and coverage `wallMs` as TLA+ machine seconds, and the `pbt` summary `wallMs` for runs whose `startedAt` falls in the round.
  - Acceptance:
    - a record per round validates, and the three rounds of a plan sum to the priced session total
    - TLA+ and PBT steps carry their machine seconds, and a surface PBT run (no feature key) is not attributed
  - Verify: `npx vitest run skills/qa-test-plan`
  - Files: `scripts/lib/metrics/record.mjs`, `formalTime.mjs`, tests

- [x] **T16 `metrics.mjs` CLI and the owner-review write hook** (M) · deps: T15
  - Proof: done `8347b55db`. Subprocess tests: two rounds sum to the transcript total up to the 2nd close. The clip helper moved to lib/task-metrics/clipUsage.mjs. There is no `--backfill` flag: rounds with no transcript are filled by Phase 8.
  - The stage wrapper writes the round on the owner-review close, as best effort. `metrics.mjs <feature-dir> [--backfill] [--dry-run]` rewrites every round.
  - Acceptance:
    - a subprocess test on a temp feature folder with a fixture trace, receipts and transcript writes valid records
    - a write failure prints a warning and the stage call still exits 0
  - Verify: `npx vitest run skills/qa-test-plan` plus a subprocess test
  - Files: `scripts/metrics.mjs`, `scripts/stage.mjs`, `scripts/lib/metrics/writeIo.mjs`, tests

- [x] **T17 qa-test-plan SKILL.md 0.2.0 (adoption listed, not yet live)** (S) · deps: T16
  - Proof: done `aa43a8b88`. Guard green; skillBudget version pin moved to 0.2.0.
  - Adds a Metrics section, the `--decision` flag, the `pbt` stage and the effort call, and adds the skill to `ADOPTED` in the guard. **Not** added to the scorecard's `ADOPTED_SKILLS` (that happens in T37).
  - Acceptance:
    - the guard is green for qa-test-plan
  - Verify: `npx vitest run lib/tests skills/qa-test-plan`
  - Files: `skills/qa-test-plan/SKILL.md`, `lib/tests/taskMetricsAdoption.test.mjs`

## Phase 5: qa-test-run (`run-metrics`)

- [x] **T18 `owner-wait` stage and effort activities** (S) · deps: T5
  - Proof: done `2fd84c8c3`.
  - A new `scripts/stage.mjs` (shared stage CLI, stages `owner-wait`). The activities are `start-approval`, `unblock`, `candidate-review`, `upload-confirm` and `other`.
  - Acceptance:
    - an unknown stage exits 2, and the gate clock comes from `owner-wait` windows
  - Verify: `npx vitest run skills/qa-test-run`
  - Files: `skills/qa-test-run/scripts/stage.mjs`, `scripts/lib/stages.mjs`, test

- [x] **T19 `test_run` record with lane steps** (M) · deps: T6, T18
  - Proof: done `2b9971b59`. The context count keys are `cases_pass`… (a bare `pass` key is refused as a credential key).
  - One record per RUN_ID. The attempts are the session windows, the steps are the coordinator plus `lane-<n>` (matched through `bySubagent`), and the counts come from `test-results.md`.
  - Acceptance:
    - a run resumed in 2 sessions → 1 record with 2 attempts and one lane step per lane
    - the human minutes are the sum of the effort entries, with a per-activity context
  - Verify: `npx vitest run skills/qa-test-run`
  - Files: `scripts/lib/metrics/record.mjs`, `lanes.mjs`, `resultsCounts.mjs`, tests

- [x] **T20 qa-test-run `metrics.mjs` and SKILL.md 0.2.0** (M) · deps: T19
  - Proof: done `3a793ad5b`. A run that is neither finished nor paused gets a warning and no record.
  - The step 7 call, the effort call at each owner stop, a Metrics section, and `ADOPTED` in the guard (not `ADOPTED_SKILLS`).
  - Acceptance:
    - subprocess test: a temp run folder → a valid record, rewritten with `versions/` kept on the next session
    - the guard is green
  - Verify: `npx vitest run skills/qa-test-run lib/tests`
  - Files: `scripts/metrics.mjs`, `scripts/lib/metrics/writeIo.mjs`, `SKILL.md`, guard

### Checkpoint D
- [x] Live run on temp copies: BCIN-6386-formal (a traced plan, its transcripts still on disk) and one qa-test-run run → records validate. Evidence saved.
  - Proof: `evidence/metrics/d-bcin-6386-formal-r1.json` (r1 $11.6265, transcript, equal to the ledger run-cost rows $1.7713 + $9.8552; TLA+ 37 s = 5 TLC runs 36.6 s; gate 53427 s; owner 1 min); `d-bcin-6386-formal-r2-drill.json` (a real owner-review close on the copy: decision changes-requested, 3 min, PBT 598 s, coverage 28 s, unavailable because 2 activities were unstamped); `d-bcin-6386-run-20261118-0952.json` (test_run finished, counts 15/13/0/26, unavailable: transcript gone). Full suite: 13478 passed; failures limited to the Node 22.18 model views (pass on 22.23.4) and the known /private/tmp credential-store test.
- [x] Review with the owner. (2026-11-27: the owner said go ahead after the Checkpoint D report; the qa-test-run unstamped rule was added first: 38806d545.)

## Phase 6: Scorecard views (read the new records; the old sources still in place)

- [x] **T21 The `taskmetrics` reader carries the new fields** (S) · deps: T3
  - Into the row facts: `steps`, `roundId`, `humanMinutes`, `gateWallSeconds`, `harnessVersion`, `jiraKey`, `phase`/`status` per step, and `decision`.
  - Acceptance:
    - the row tests cover a `plan_round`, a `test_run` and a `defect_verification` with steps
  - Verify: `npx vitest run skills/harness-scorecard/scripts/test/readers`
  - Files: `readers/taskmetrics/rows.mjs`, test
  - Proof: 3fa092c48 (implementer; reviewed). RED 5/5, GREEN readers 1309 tests. No facts allowlist exists. Follow-up ace3895ae: a row is dated by the earliest attempt start (backfill and rewrites keep the run day).

- [x] **T22 Feature → rounds view model, API and `status --breakdown feature`** (M) · deps: T21
  - The pure `ui/featureRounds.mjs`, grouped by Jira key, with variant folders rolled up and a "no feature" row.
  - Acceptance:
    - the feature totals (plan, run, author, TLA+, PBT, AI, machine, owner minutes, gate) equal the sum of their rounds
    - unknown stays null, and the API and status give the same numbers
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `ui/featureRounds.mjs`, `ui/functionsApi.mjs`, `cli/statusCommand.mjs`, tests
  - Proof: f7f78d96c (implementer; reviewed). featureRounds + featureRoundTotals; USD and gate clock split by skill (planGateSeconds/runGateSeconds) so an unavailable run never blanks the plan; status and API share one call. Suite 3636 passed.

- [x] **T23 Feature → rounds UI** (M) · deps: T22
  - The `fnFeatureRounds.js` table, the round stacked bars (TLA+ and PBT highlighted), the measure toggle, the time bar and a table fallback.
  - Acceptance:
    - renders from the API fixture, and the render tests pass
    - Playwright, desktop and mobile, → `output/playwright/feature-rounds-*.png`
  - Verify: `npx vitest run skills/harness-scorecard` plus Playwright
  - Files: `ui/js/render/fnFeatureRounds.js`, `ui/styles/featureRounds.css`, `fnPanel.js`, `fnConfig.js`, test
  - Proof: a9ad870bc (implementer; reviewed). Playwright on a sandbox root (real BCIN-6386 records) → output/playwright/feature-rounds-*.png; mobile width fix in follow-up.

- [x] **T24 Rename RTT verify → Defect verify (server side, with an alias)** (S) · deps: —
  - The function id becomes `defect-verify`, and `rtt-verify` is still accepted in the URL, the API filter and saved state.
  - Acceptance:
    - old and new ids return the same `/api/functions` body, and `verify.*` metric ids are unchanged
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `metrics/functions.mjs`, `metrics/catalog.mjs`, `ui/server.mjs` (alias), tests
  - Proof: 809470e3c with T25 (implementer; reviewed). FUNCTION_ALIASES/canonicalFunctionId/canonicalMetricId; cost.total:rtt-verify computes the defect-verify total. /api/functions has no fn filter, so no alias is needed there.

- [x] **T25 Rename (UI labels)** (S) · deps: T24
  - The labels in `fnConfig.js`, `cost.js`, `scorecard.js`, `verifyEvidencePanel.js`, `fnLists.js` and `api.js`.
  - Acceptance:
    - `rg -n "RTT verify|Verify \(RTT\)"` finds nothing in the UI. "RTT" stays only for the pilot queue
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: the 6 UI files above (split in two commits if needed)
  - Proof: 809470e3c. rg "RTT verify|Verify \(RTT\)" in ui/ finds nothing; TAB_ALIASES opens #rtt-verify; a test pins it to the server alias map.

- [x] **T26 Defect verify drilldown model, API and `--breakdown defect-stage`** (M) · deps: T21, T9
  - The pure `ui/defectVerify.mjs`: defects → runs → stages, the per-stage aggregates, the batch overhead row and the inclusion mix.
  - Acceptance:
    - the stage costs of a defect sum to its record total, and batch overhead is never spread over defects
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `ui/defectVerify.mjs`, `ui/functionsApi.mjs`, `cli/statusCommand.mjs`, tests
  - Proof: ac20238d1 (implementer; reviewed). Mode from verify_batch batch_runs; settle from verifiedDefects. Follow-up e392d53ae: an unavailable defect-verify run keeps its stage steps with null cost.

- [x] **T27 Defect verify drilldown UI** (M) · deps: T26, T25
  - The `fnDefectVerify.js` defect table, the run rows, the stage bars with the toggle and the stage table.
  - Acceptance:
    - Playwright, desktop and mobile, a defect expanded to its stages → `output/playwright/defect-verify-*.png`
  - Verify: `npx vitest run skills/harness-scorecard` plus Playwright
  - Files: `ui/js/render/fnDefectVerify.js`, `ui/styles/defectVerify.css`, `fnPanel.js`, test
  - Proof: 585b68ea1 (implementer; reviewed). Playwright on the sandbox root, BCIN-10936 expanded to its 9 stages → output/playwright/defect-verify-*.png (desktop and mobile).

### Checkpoint E
- [x] The scorecard suite is green, and the Playwright evidence is saved.
  - harness-scorecard 3719 passed. Wide run (lib, qa-test-plan, qa-test-run, defect-verify, automation-review): 9989 passed; the 10 failures are the known ones (9 Node 22.18 model views, the /private/tmp credential-store test).
  - Evidence: output/playwright/feature-rounds-{desktop-table,desktop-expanded-usd,desktop-expanded-machine,mobile-expanded}.png and defect-verify-{desktop-table,desktop-expanded-wall,desktop-expanded-usd,mobile-expanded}.png, from a sandbox root (a copy of the ledger plus records written by the real skills from copies of the BCIN-6386 plan and runs and the 17 defect-verify runs; the r2 drill record copied from evidence).
  - Found by the sandbox and fixed: e392d53ae (unavailable defect runs keep stages), ace3895ae (row date = run start).
  - Backfill input noted for Phase 8: 15 of 17 defect-verify runs write no record ("no verdict recorded": no apply.json/results.json), and the BCIN-1140 and BCIN-152 runs have no qa-test-run stamps (invalid record, no attempt), and the older plan folders have no closed owner-review stage.
- [ ] Review the two views with the owner.

### Owner decisions (2026-11-27, answers to the handoff's open questions)

Accepted by the owner when Phase 7 was started. The tasks below change Phase 0–6 code; they are queued, not yet done.

- **Q1, feature total when some rounds are unpriced:** show `$X+ (k of n priced)` as a lower bound, in place of "not recorded". → **T27a**
- **Q2, agent cost while the owner-review gate is open:** keep it as its own `gate` step (the current behaviour; no change).
- **Q3, `questions` in plan_round is always null:** add an open-questions count to the plan reader and fill `questions`. → **T27b**
- **Q4, no plan_round record on owner-review `--fail`/`--skip`:** write one (the decision says how the round ended). → **T27c**

- [x] **T27a Feature total as a lower bound** (S) · deps: T23
  - Acceptance: a feature with k of n rounds priced shows `$X+ (k of n priced)`, where X sums the priced rounds; all priced → `$X`; none priced → "not recorded". Desktop and mobile Playwright evidence.
  - Files: `skills/harness-scorecard/scripts/lib/ui/featureRounds.mjs`, `featureRoundTotals.mjs`, tests
  - Proof (0b2f3d320; implementer, reviewed by the coordinator):
    - RED: 4 failing (featureRounds pricedUsd ×2, the fnFeatureRounds cell text, status --breakdown feature).
    - GREEN: `npx vitest run skills/harness-scorecard` 355 files, 3722 tests passed.
    - Design: a new `pricedUsd` beside `totals` (`{ sum, k, n }` for usd, planUsd, runUsd, authorUsd; each column counts its own rounds). `totals` keep the null rule, so API users see no change; status prints `pricedUsd` from the same call. TLA+/PBT USD (step-derived) keep "not recorded". Sorting still treats a partly priced total as null.
    - Playwright on a scratch sandbox root (real BCIN-6386 and BCIN-10750 records written by the skills' own writers with `QA_SKILLS_MAIN_ROOT`): BCIN-6386 reads "$11.63+ (1 of 4 priced)" → `output/playwright/feature-lower-bound-{desktop,desktop-expanded,mobile}.png` (not in git). Noted, not changed: the cell wraps on mobile, and the 1008 px table scrolls inside its box with no hint.
- [x] **T27b Open-questions count in plan_round** (S) · deps: T13
  - Acceptance: `questions` holds the plan's open-questions count; a plan with no questions section gives 0 only when the section exists and is empty, otherwise null.
  - Files: `skills/qa-test-plan/scripts/lib/metrics/planFacts.mjs`, `roundFacts.mjs`, `record.mjs`, tests
  - Proof (7b6e329a7; implementer, reviewed by the coordinator):
    - RED: `questionCount.test.mjs` could not import its module; 2 planFacts tests got `questions: null`.
    - GREEN: `npx vitest run skills/qa-test-plan` 826 passed, 9 failed (the known Node ≥ 22.18 model views). `writeIo.test` now expects 0 for a plan whose section says `_(none left)_`.
    - Rule (`questionCount.mjs`): each top-level list item under `## Open questions`; a "None…" item or `_(none left)_` gives 0; an item marked `**Answered` is not open; no section → null. Read-only on the primary checkout: BCIN-10482 7, BCVE-11350 15 (4 answered of 19), BCIN-6386 1, 7 plans 0, 3 plans null.
    - `roundFacts.mjs` and `record.mjs` needed no change.
- [x] **T27c plan_round record on owner-review `--fail`/`--skip`** (S) · deps: T14
  - Acceptance: `stage.mjs --stage owner-review --fail|--skip` writes the round's record, best effort, with the decision `failed`/`skipped`; `--close` is unchanged.
  - Files: `skills/qa-test-plan/scripts/stage.mjs`, `scripts/lib/stages.mjs`, `scripts/lib/metrics/rounds.mjs`, `writeIo.mjs`, tests
  - Proof (ea9032770; implementer, plus the coordinator's scorecard reader change):
    - RED: 5 failing (3 stage, 2 rounds); the scorecard rows test got `decision: null` for `failed`.
    - GREEN: `npx vitest run skills/qa-test-plan` 826 passed, 9 known failures; `npx vitest run skills/harness-scorecard` 3723 passed.
    - A fail/skip round with no owner-decision step gets `failed`/`skipped`; an explicit owner-decision step still wins. `--minutes` stays `--close` only (the shared CLI refuses it), so fail/skip rounds carry no minutes.
    - The scorecard's taskmetrics reader keeps `failed`/`skipped` as plan decisions. SKILL.md 0.2.1.

## Phase 7: Other skills (one checkout each, in parallel)

- [x] **T28 qa-wdio-author record builder** (M) · deps: T6
  - The `wdio_author_run` record: the stage steps, planner and implementer cost added to their stages, machine time for local and CI runs, and halt gaps as gates.
  - Acceptance:
    - fixtures: finalized; halted at plan then resumed (2 attempts); failed at local_run
  - Verify: `npx vitest run skills/qa-wdio-author`
  - Files: `scripts/lib/metrics/record.mjs`, `steps.mjs`, tests
  - Proof (84eecc084):
    - RED: the 4 new test files failed on import (`Cannot find module '../../lib/metrics/facts.mjs'`, `halts.mjs`, …) before any code existed.
    - GREEN: `npx vitest run skills/qa-wdio-author` passes 967 of 968; the one failure is `policy/hardcodePolicy.test.mjs`, which already fails on main (`tqmsuser` in `references/planner-task.md`). The metrics tests: 4 files, 36 tests.
    - Fixtures: finalized; halted at plan then resumed in a second session (a `run` and a `resume` attempt, a `plan-unconfirmed` gate step with its wall seconds and the reported minutes); failed at local_run; halted at ci_job with the gate open; no transcript → every cost null; trace activity outside every stamp → unavailable.
    - Spec corrections: `pr_url` and `ci_job` live in `task.json`; a resume inside the same Claude session is one attempt, and its gate closes at the first non-io trace record after the halt; `clipSessionUsage` drops `agentType`, so subagents are matched by the output file in their task text, then by stage window.

- [x] **T29 qa-wdio-author hook, `--human-minutes` and SKILL.md 0.2.0** (M) · deps: T28, T5
  - The `runDriver` finally writes the record on every exit path. Resume verbs take `--human-minutes` (activity = halt reason). `run.sh metrics`.
  - Acceptance:
    - a halt (exit 5) and a success both write a valid record, and the guard is green
  - Verify: `npx vitest run skills/qa-wdio-author lib/tests` plus a subprocess test
  - Files: `runDriver.mjs`, `run.mjs`, `scripts/lib/metrics/writeIo.mjs`, `SKILL.md`, guard
  - Proof (43e36d605):
    - RED: 20 new tests failed first (`--human-minutes` an unknown flag, no record written, `metrics` read as a FEATURE); `answerEffort` and `writeIo` tests could not load.
    - GREEN: in the focused run below, the only qa-wdio-author failure is the `tqmsuser` hardcode-policy test, which also fails on main. A halt (exit 5) and a resume that runs on (exit 0) both write a valid record through the real `runSkill` path; `--human-minutes` shows in the record; a subprocess smoke test covers `run.sh metrics`.
    - Decisions: `--human-minutes` needs `--resume` on a halted run, and is saved before the run continues; it also accepts `analysis-unconfirmed`. The halt reason comes from `task.json` `stages.<stage>.reason`.

- [x] **T30 qa-wdio-fix-jobs record builder (rounds by plan digest)** (M) · deps: T6
  - The `wdio_fix_run` record: draft and digest rounds, the verdict from `pr-link` events and trace fails, and `(between steps)`.
  - Acceptance:
    - fixtures: draft only; one approved round with a PR; two digests; Codex `unavailable`
    - a `--case` folder writes nothing
  - Verify: `npx vitest run skills/qa-wdio-fix-jobs`
  - Files: `scripts/lib/metrics/record.mjs`, `rounds.mjs`, tests
  - Proof (526086f9d):
    - RED: the 4 new test files failed on import (`record`, `rounds`, `stageWindows`, `caseFolder`) before any code existed.
    - GREEN: `npx vitest run skills/qa-wdio-fix-jobs` passes 38 files, 350 tests (re-run by the coordinator).
    - Fixtures: draft only; one approved round with a PR; two digests → two rounds whose costs sum to the session cost; a Codex session → unavailable; a `--case` folder (`handoff/fix/<slug>` or an approved-draft plan) → no record.
    - Findings handed to T31: `fix_plan.json` holds only the current approval (the builder takes `priorApprovals`; records store `context.plan_digest` and `approved_at`); no halt time is written, so the `plan-review` gate needs a trace stage; work before the first stamped verb is outside every session window.

- [x] **T31 qa-wdio-fix-jobs hooks, `plan-review` gate and SKILL.md 0.2.0** (M) · deps: T30, T5
  - `record-pr` and a new `run.sh metrics` write the record. The `plan-review` stage gives the gate clock, and the effort calls at plan and assertion approval are added.
  - Acceptance:
    - subprocess tests for both verbs, and the guard is green
  - Verify: `npx vitest run skills/qa-wdio-fix-jobs lib/tests`
  - Files: `scripts/run.sh`, `scripts/lib/stamp.sh`, `scripts/lib/metrics/writeIo.mjs`, `SKILL.md`, guard
  - Proof (bf8cafadc):
    - RED: 12 tests failed first (no `priorApprovals.mjs`; `begin`, `plan-review` and `metrics` printed usage; `record-pr` wrote no record).
    - GREEN: `npx vitest run skills/qa-wdio-fix-jobs` passes in the focused run below; `bash tests/qa-wdio-fix-jobs-session-stamp.sh` and `bash tests/qa-wdio-fix-jobs-trace.sh` pass.
    - Covered: subprocess tests of `record-pr` and `run.sh metrics` with a real transcript; a `--case` folder untouched; two digests → two records plus draft, stable on a re-run; Codex → unavailable.
    - Resolved T30's findings: earlier approvals rebuilt from existing records (`priorApprovals.mjs`); `run.sh plan-review open|close` traces the gate (no script writes `approved_at`; the agent does); `run.sh begin` stamps the start of a direct run.
    - ADR-0044 amended 2026-11-27: fix-jobs writes its own task metrics; the recorder route stays banned (`workflowDocs.test.mjs` updated openly).

- [x] **T32 Scheduled automation-review: session JSON → attempts** (M) · deps: T4
  - `sessionJsonCost` moves into `automation-review/scripts/lib/metrics/sessionJson.mjs`. `run.sh metrics session` adds the attempt for each letter, as `reported`, and the transcript window with the same session id is dropped.
  - Acceptance:
    - one fixture per letter, an `is_error` session, and no double count when a stamp exists
  - Verify: `npx vitest run skills/automation-review`
  - Files: `scripts/lib/metrics/sessionJson.mjs`, `sessionAttempt.mjs`, `scripts/run.sh`, tests
  - Proof (dc2669550):
    - RED: the 3 new test files failed on import; then a `normalizeCosts` case and a merge case got `transcript` where `reported` was expected.
    - GREEN: `npx vitest run skills/automation-review` passes 292 files, 3538 tests (re-run by the coordinator).
    - Covered: one fixture per letter, an `is_error` session, no `total_cost_usd`, no double count with a stamped transcript (pure and on disk), idempotent re-append, a parity check against the scorecard reader, and subprocess tests of `run.mjs metrics session`.
    - Design: attempts carry no session id in the contract, so a record keeps `context.reported_session_ids`. The same session's transcript-priced attempts, in every record of the run, are set to 0 with `cost_source: reported` (kept in place so the end-step merge never adds them back). `normalizeCosts` (automation-review `common.mjs`) now uses `costSourceOf`, so a later merge keeps `reported`.
    - Findings handed to T33: D's `script_fix` record exists only after `finish-fix`; B runs per run folder, with no case.

- [x] **T33 `scheduled.sh` hook and backfill of `logs/sessions`** (S) · deps: T32
  - Calls `metrics session` after each `run_session`. `metrics backfill` reads the 5 existing files.
  - Acceptance:
    - a dry path test with a fixture JSON
    - the backfilled totals for the 5 sessions equal the scorecard's current values
  - Verify: `npx vitest run skills/automation-review` plus `bash tests/` if applicable
  - Files: `scripts/scheduled.sh`, `scripts/lib/metrics/backfill.mjs`, tests
  - Proof (0a4083e5c):
    - RED: 8 vitest tests failed and `sessionFiles.test.mjs` could not load; `bash tests/automation_review_scheduled.sh` had 8 failures in the new section 27.
    - GREEN: `npx vitest run skills/automation-review` passes in the focused run below; `bash tests/automation_review_scheduled.sh` 110 passed, 0 failed.
    - Real data, dry run only, against the primary checkout: the 5 historic sessions total $10.1444834 in the backfill and in the scorecard reader, each session equal; a checksum listing of `output/automation-review` (328,058 entries) was identical before and after.
    - Decisions: B without `--case` goes to the run's `review_run` (SPEC-areview-scheduled updated); D is added after `finish-fix`/`settle-fix`; in a backfill D's case comes from the run's fix facts (`no-case` when none), untested on real D files because none exist.

### Checkpoint F
- [x] All the skill suites and the guard (now 6 skills plus automation-review scheduled) are green.
- [x] Merge the parallel checkouts one at a time, then run the full focused suite.
  - Proof: the three skills were built in one checkout (disjoint skill folders, coordinator commits per task), so there was nothing to merge. Focused run `npx vitest run lib/task-metrics lib/tests skills/defect-verify skills/qa-test-plan skills/qa-test-run skills/qa-wdio-author skills/qa-wdio-fix-jobs skills/automation-review skills/harness-scorecard` on Node 22.13: 1066 of 1069 files, 10988 passed, 10 failed, 1 skipped. All 10 failures also fail on main: 9 qa-test-plan model-view tests need Node ≥ 22.18 (`check-model-coverage`, `model-walks`), and `hardcodePolicy.test.mjs` flags `tqmsuser` in qa-wdio-author `references/planner-task.md`. Both bash suites pass.

## Phase 8: Backfill from the ledger

- [x] **T34 Ledger read and source chooser** (M) · deps: T4, T15, T19, T28, T30, T9
  - Pure: per run folder, choose (1) live transcript, (2) traced run-cost, (3) single-run session row, (4) `shared_session`, or (5) `unavailable`. The ledger read takes the latest revision including retired ones.
  - Acceptance:
    - one test per source case, with real row shapes from the audit (no secrets)
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `scripts/lib/backfill/choose.mjs`, `ledgerRead.mjs`, tests
  - Proof (58fb6ffa3; implementer, reviewed by the coordinator). Design first: [design-backfill.md](design-backfill.md), a read-only pass over the code and a copy of the primary ledger.
    - RED: all 6 new test files failed on import before any code existed.
    - GREEN: `scripts/test/backfill` 6 files, 37 tests; `npx vitest run skills/harness-scorecard` 361 files, 3760 tests; `npx vitest run lib/tests` 666 passed, 1 skipped.
    - Modules: `ledgerRead` (read-only `DatabaseSync`, never `openStore`; retired revisions kept), `usageIndex`, `runs` (`groupRuns`, `--case` fix folders skipped), `sessionParts`, `sessionPlan`, `units`, `choose`.
    - The trimmed fixture keeps all 56 real usage rows (fake session ids, real USD). Chosen ledger USD per skill: plan 35.4192, run 370.2254, author 131.2089, fix-jobs 84.3786, defect-verify 52.5570; rest of session excluded 14.5686 + 34.7870 + 14.7083; no cross-skill part; 6 shared units (3 defect-verify, 1 author, 1 fix-jobs group, 1 Codex fix-jobs with no USD).
    - Choices: a run's source is its weakest session's; a run with its own byRun share inside a group keeps that share and links the unit; links to a Codex unit carry usd null, not 0; reported − priced (12 lines, $8.36) is reported, never recorded.

- [ ] **T35 `backfill-task-metrics.mjs` with reconciliation and dry run** (M) · deps: T34
  - Builds each record with the skill's own builder and writes it with `writeTaskMetrics`. It never overwrites a non-backfill record, and the reconciliation report compares against the T0 snapshot.
  - Acceptance:
    - temp ledger plus temp runs: a dry run writes nothing; a real run writes valid records; a second run writes nothing; a total mismatch aborts
  - Verify: `npx vitest run skills/harness-scorecard` plus a subprocess test
  - Files: `scripts/backfill-task-metrics.mjs`, `scripts/lib/backfill/reconcile.mjs`, `writeIo.mjs`, tests
  - Proof (6606d1ec0; implementer plus one follow-up, reviewed by the coordinator):
    - RED: each new test file failed on import; the CLI tests failed on the missing entry point; the follow-up's fallback and T0-warn tests failed first (the CLI fallback case exited 1).
    - GREEN: `scripts/test/backfill` 17 files, 112 tests; `npx vitest run skills/harness-scorecard` 372 files, 3835 tests; `lib/tests` 666 passed, 1 skipped.
    - CLI subprocess tests: a dry run leaves the tree checksum unchanged; `--write` writes valid records; a second `--write` writes nothing; a planted mismatch exits 1 with nothing written; bad arguments or a managed root exit 2.
    - Modules: `inventory`, `skillRecords`/`planRecords` (each skill's own builder, nothing written), `steps`, `overlay`, `sharedRecord`, `syntheticRound`, `assemble`, `fallback`, `reconcile`, `t0`, `report`, `writeIo`, `pipeline`; all under 100 lines.
    - Coordinator decisions after a sandbox dry run (design-backfill.md 2 and 11): a transcript run more than $0.01 from its ledger split falls back to the ledger source; T0 differences warn, never abort.
    - Review fixes (reviewer persona, after the real run; none affected it): any write-plan status other than write/unchanged (LIVE_RECORD, OUTSIDE_OUTPUT, MISSING_FOLDER, INVALID) now aborts the run, so a skipped record can no longer pass reconciliation; records are prechecked with `taskMetricsWriteErrors` (new, read-only, used by `writeTaskMetrics`), so `--write` is all or nothing; `metrics/versions` must resolve inside `output/`. RED 11 tests; GREEN `skills/harness-scorecard lib/task-metrics lib/tests` 4673 passed, 1 skipped. The post-fix dry run on the primary checkout: exit 0, nothing to write, no problems.

- [ ] **T36 Dry run on the primary checkout** (S) · deps: T35
  - The report goes to `evidence/metrics/t36-backfill-dry-run.md`, with per-skill totals next to T0.
  - Acceptance:
    - every skill's total equals T0 within tolerance, or the difference is explained
  - Verify: the saved report
  - Files: evidence only
  - Proof: [evidence/metrics/t36-backfill-dry-run.md](evidence/metrics/t36-backfill-dry-run.md).
    - Exit 0, no abort, no problem. Every skill's records equal what the scorecard pays today on the current ledger (diff 0): plan 41.7217, run 370.2254, author 131.2089, fix-jobs 84.3786, defect-verify 52.5570.
    - Next to T0: run, author and automation-fix equal; new-feature-test +6.3024 = BCIN-10750, written to the ledger after T0; plan per-run 23.7927 left BCIN-6386-formal out as pending; defect-verify had no T0 figure.
    - Nothing written: a stat listing of the 72,417 files under the touched folders and the ledger was identical before and after; a sandbox copy (content-hashed) gave a byte-identical report.
    - Rehearsal on the sandbox copy: `--write` 25 valid records, a second `--write` 0, no `versions/`.
    - Focused run (`lib/task-metrics lib/tests` and the harness-scorecard, qa-test-plan, defect-verify, qa-test-run, qa-wdio-author, qa-wdio-fix-jobs suites) on Node 22.13: 7569 passed, 1 skipped, 10 failed, all 10 known on main (9 Node ≥ 22.18 model views, `hardcodePolicy` `tqmsuser`).

### Checkpoint G: owner gate
- [x] **The owner approves the dry-run report.** Then the real backfill writes records into the primary checkout's `output/`, and the result goes to `evidence/metrics/t36-backfill-real.md`.
  - Approved 2026-11-27. Real run: 25 records written and valid, a second run wrote 0; `collect --sources taskmetrics` loaded them into the primary ledger (0 retired). Plan, run, author and automation-fix totals unchanged against T0; defect-verify now 52.557. Proof: [t36-backfill-real.md](evidence/metrics/t36-backfill-real.md).

## Phase 9: Scorecard reads records only

- [x] **T37 Adopt in the scorecard; Spend and cost.* from records** (M) · deps: G — done 2026-11-27; Spend = T0 (+BCIN-10750), cost values of the re-fixtured tests kept, 4508 passed. Time values change (open, owner): [t37-spend.md](evidence/metrics/t37-spend.md)
  - The 5 skills join `ADOPTED_SKILLS`. `metrics/totals.mjs`, `cost.mjs` and `costSkills.mjs` read task-metric rows.
  - Acceptance:
    - the re-fixtured tests keep their expected values, and Spend for the T0 window equals T0
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `readers/usage/adopted.mjs`, `metrics/totals.mjs`, `metrics/cost.mjs`, `metrics/costSkills.mjs`, tests

- [x] **T38 Formal tab and Cost by step from records** (M) · deps: T37 — done 2026-11-27; Cost by step run totals = Spend for every function on the real records
  - `formalShare`, `formalCosts`, `formalTab` and `costSteps*` read `steps` from records.
  - Acceptance:
    - the formalApi, formalCosts and costStepsSession tests keep their output
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `metrics/formalShare.mjs`, `ui/formalCosts.mjs`, `ui/formalTab.mjs`, `ui/costSteps.mjs`, `ui/costStepRows.mjs`

- [x] **T39 Feature cost, dims and the evidence panels from records** (M) · deps: T37 — done 2026-11-27; All features = New feature test Spend (543.1560); panels list record paths; costSessions → costRecords
  - `featureCost`, `featureTable`, `dims` (feature from `jira_key`), `costSessions` ("records behind a number"), and `plan`/`author`/`evidenceParts` (the record list, transcript location removed).
  - Acceptance:
    - the tests keep their values, and the panels show record paths
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `ui/featureCost.mjs`, `metrics/dims.mjs`, `ui/costSessions.mjs`, `ui/evidenceParts.mjs`, `ui/planEvidence.mjs` (`authorEvidence` in a follow-up commit)

- [x] **T40 Settle and merge without usage lanes** (M) · deps: T37 — done 2026-11-27; linkRecords links the same 316 units the usage join did; no flip-flop across collects
  - `collector/settle/usage.mjs` links units to records by run id, key and PR, and takes the model from the record. The `collector/merge.mjs` carry-over is removed.
  - Acceptance:
    - the settle tests keep their unit links
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: `collector/settle/usage.mjs`, `collector/merge.mjs`, `ledger/origin.mjs`, tests

- [x] **T41 Delete the log readers; retire the usage lanes** (M) · deps: T38, T39, T40 — done 2026-11-27; sandbox collect retired 81 usage rows once, second collect 0; 64 cost/time values identical
  - Deletes `readers/usage/` log readers and `readers/areview/sessionLog*`. The usage source keeps only stamps. The `session-usage` and `run-cost` families are retired once.
  - Acceptance:
    - the suite is green, and `collect` writes no usage-lane row
  - Verify: `npx vitest run skills/harness-scorecard`
  - Files: deletions under `readers/usage/` and `readers/areview/`, `collector/sources.mjs`, `collector/families.mjs`

- [x] **T42 Guard and docs** (S) · deps: T41 — done 2026-11-27; guard green, RED on planted and on the two indirect backfill readers before their exemption; backfill exempt by name (SPEC revised)
  - Adds `lib/tests/noSessionLogInScorecard.test.mjs` (comments included, with a planted-violation self-test), and updates `METRICS-CATALOG.md`, the harness-scorecard SKILL.md collect line and AGENTS.md.
  - Acceptance:
    - the guard is green and fails on a planted violation
  - Verify: `npx vitest run lib/tests`
  - Files: `lib/tests/noSessionLogInScorecard.test.mjs`, `docs/2026-11-14-claim-ledger/METRICS-CATALOG.md`, `skills/harness-scorecard/SKILL.md`, `AGENTS.md`

- [x] **T43 Before/after diff and final evidence** (S) · deps: T42 — done 2026-11-27 with the owner's four decisions; cost = T0 (+BCIN-10750), AI time from steps with wall time apart, tokens from steps; Playwright saved ([t43-status-diff.md](evidence/metrics/t43-status-diff.md))
  - Collects, then diffs `status --json` against T0, and captures every tab in Playwright.
  - Acceptance:
    - `evidence/metrics/t43-status-diff.md` shows no cost or time change beyond tolerance for the T0 window
    - Playwright of the Overview, New feature test, Defect verify and Formal tabs is saved
  - Verify: the full focused suite plus the saved evidence
  - Files: evidence only

### Final checkpoint
- [x] Every spec's success criteria is met, with evidence (records-only criterion 1 as amended by the owner's 2026-11-27 decisions; t43-status-diff.md).
- [x] Review with the code-reviewer, security-auditor and test-engineer personas, and resolve their findings (2026-11-27: all required and optional findings fixed; 4250 + 4126 tests green; Playwright `output/playwright/review-fixes/`).
- [ ] Owner review before merge. Push or PR only when the owner asks.

## Phase 10: New feature test tab layout and thinking effort ([SPEC-nft-tab-layout](SPEC-nft-tab-layout.md))

Owner asks, 2026-11-27. Stacked on `claude/task-metrics-phase9`. There are two tracks: UI (T44 → T45 → T46, which share
`fnPanel.js`, so they run in series) and effort (T47 → T48 → T49). T50 closes both. Every task is TDD: RED, GREEN, refactor, commit.

- [x] **T44 Layout order (L1).** A per-tab layout in `ui/js/render/fnConfig.js` drives `fnPanel.js`. The New-feature
  defects list becomes the tab's last section, titled with its count.
  Accept: a test of New feature test's h2 order gives the L1 list, and the other tabs' panel HTML is byte-identical before and after
  (a test with fixed fixtures). Verify: `npx vitest run skills/harness-scorecard/scripts/test/ui`.
- [x] **T45 Cost by step note (L3).** `fnCostSteps.js`: a data-driven note under the step table when a `(not recorded)`
  row exists. Accept: there are tests with the row and without it. Verify: `fnCostSteps.test.mjs`.
- [x] **T46 One By feature table (L4).** `fnFeatures.js` takes the rounds block, and the row detail reuses
  `fnFeatureRoundsBars.js`. The `fnFeatureRounds.js` section is removed, and its CSS moves to per-row selectors.
  Accept: there are tests for a matched row with a detail, an unmatched rounds feature appended, the no-feature group, sorting keeping each
  detail under its row, the toggle and fallback rendered once, and no "Cost by feature → round" heading. Verify: the ui tests.
- [x] **T47 Effort contract and reader (L5).** `schema.mjs`, `validate.mjs`, the new `thinkingEffort.mjs`, and `ownCostIo.mjs`
  and `costIo.mjs`, which return `thinkingEffort`. Accept: there are reader tests (Claude, Codex, mixed, invalid, none) and
  validation tests (accepted, rejected, absent). The I/O tests use a temp projects dir. Verify: `npx vitest run lib/task-metrics lib/tests`.
- [x] **T48 Effort in the writers (L5).** Each writer listed in the spec sets `thinking_effort` on the attempts it builds from a read
  session. Accept: each writer's test with a transcript that carries effort, and one without it (key absent). Verify: each skill's tests.
- [x] **T49 Effort on the scorecard (L5).** `attemptView`, the function and skill effort summary (server), `fnCost.js`
  (stat, Effort column, records), and `runCostPanel.js`. Accept: there are tests for known, mixed and unknown effort (shown as "not recorded"),
  with coverage k/n. Verify: `npx vitest run skills/harness-scorecard`.
- [x] **T50 Verify and hand off.** Run the full vitest. Serve the t43 sandbox and capture desktop and mobile Playwright of the New feature test tab
  (default, a feature row expanded, mobile expanded) under `output/playwright/nft-layout/`, with 0 console errors. Update the handoff.

Phase 10 done (2026-11-27). Owner follow-up: "Records behind this" on New feature test is grouped by feature (one collapsible block per
feature: key · records · spend). Review fixes: the (not recorded) note shows only on flat views; qa-test-explore writes thinking_effort; an
appended "No feature" row stays last. Proof: `npx vitest run` over harness-scorecard, lib, and the touched skills passes except the
known Node-version failures (9 qa-test-plan model-view tests, qa-test-explore deps `--use-system-ca`); Playwright desktop and mobile in
`output/playwright/nft-layout/`, 0 console errors. Merged with main's defect-verify auto mode (#1296): its request-level effort on the
Defect verify model chips stays beside the attempt-level effort added here.
