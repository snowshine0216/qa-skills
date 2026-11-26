# Todo: pipeline scope + task-metrics contract

Spec: [`SPEC.md`](SPEC.md) · Plan: [`plan.md`](plan.md). Every code task is TDD: RED, then GREEN,
then refactor, then commit. Record the proof under each task when it is done.

## Phase 0
- [x] **T0 Baseline** (evidence/t0-status.json; fixtures in skills/automation-review/scripts/test/adapters/wdio-jenkins/fixtures/rounds-2026-11-26/): save today's `status --metric` cost and areview outputs and the five live view
  snapshots (secrets removed) to `docs/2026-11-26-pipeline-scope/evidence/`.

## Phase 1: Foundation
- [x] **T1 `lib/task-metrics` contract** (M)
  - Proof: RED 6 files "Cannot find module"; GREEN `npx vitest run lib/task-metrics` 9 files / 120 tests. Secret = `secret: true` field, credential key name (`lib/credentialExposure.mjs`), or a `[REDACTED]` mark from `lib/redaction.mjs` (hosts/IPs masked by it are not secrets). Evidence existence is checked by `writeTaskMetrics`.
  - Acceptance: schema v1 with `round_id`, `attempt` and `attempts[]`; the validator rejects unknown
    keys, negative numbers, paths outside the run folder, secrets, `attempt ≠ attempts.length`, and
    totals that differ from the attempt sums; an atomic writer with `versions/`. The owner's example
    (plus the new fields) validates.
  - Verify: `npx vitest run lib/task-metrics`
- [x] **T2 Move the pure transcript costing to `lib/task-metrics/cost.mjs`** (M)
  - Proof: scorecard + lib/run-trace 386/4610 before, 395/4730 after; `run.sh status` identical to t0 (all 64 cost/token/time metrics, 2685 rows); 16 real sessions (259 subagent transcripts) price identically old vs new.
  - Acceptance: per-session and per-subagent cost; the scorecard re-imports it; the moved tests pass;
    the T0 cost numbers are unchanged.
  - Verify: `npx vitest run lib/task-metrics skills/harness-scorecard`
- [x] **T3 Jenkins reads: `inQueue`, lastBuild causes, and a parent's `MSTR_PLATFORM_VERSION`** (S)
  - Acceptance: `view-snapshot` gains `inQueue` and causes; a parent `status` read returns only
    `MSTR_PLATFORM_VERSION` (a test asserts no other parameter key leaves `jenkinsIo`); a child's
    last-10 builds by cause; existing callers are unaffected.
  - Proof: RED 14 failing; GREEN 79/79. `status --build N` now honours `--tree` (it ignored it, which would have fetched every parameter). `parentBuild` returns 5 keys only; a leak test checks no other parameter name/value (incl. `webServerPassword`) appears.
  - Verify: `npx vitest run skills/jenkins`

## Phase 2: Rounds and profiles
- [x] **T4 `round.mjs`** (M)
  - Proof: RED (snapshot 9 failing, round/versionOrder unloadable); GREEN 24/24 round + 30/30 snapshot/versionOrder; adapters+io+jenkins 805/805. Live fixtures: customapp 10 jobs / 1 straggler; grid 71 / 2 no-version stragglers (Dashboard#68, Xiong#162); libraryhome 34; reporteditor 33; subscription 5 + 1 pending (Snapshot_E2E building). All `@11.6.1200.0167`.
  - Acceptance: on the five fixtures, every view's round is `@11.6.1200.0167` with the probe's
    parents (ReportEditor #922 + #894; Grid #252, #410 and #421); Dashboard#68 (empty version) is a
    straggler; jobs started by hand, disabled jobs and multijobs are excluded; pending is detected;
    a requested older version picks children by cause; versions compare numerically.
- [x] **T5 Gather and run use the round** (M)
  - Acceptance: only the round's child builds are reviewed, and multijobs never become cases;
    builds already reviewed are skipped (`ROUND_ALREADY_REVIEWED`); a same-version multijob re-run
    adds `re-run` attempts; the platform version and `pending[]` appear in run.json, the summary,
    the report, `status` and `list`; `view` and `pipeline` are on every case; `--platform-version`
    and `--allow-pending` work.
- [x] **T6 `schedule due` and the round deadline** (S)
  - Acceptance: a pending round before the deadline gives `round-pending` and is skipped; after the
    deadline it is reviewed.
- [x] **T10 Five profiles, `afternoon` retired, `legacyProfiles` history** (M)
  - Acceptance: `schedule.model` is `claude-sonnet-5-5`; history, R-DUP, clearance, open calls and
    the hand check of earlier calls find `afternoon` calls by source view; the self-test profile is
    updated; `grok-bot.md` lists five tasks.
  - Proof: RED 82 failures / 15 files after removing afternoon.json; GREEN automation-review + qa-review + schedule 300 files / 3895; legacyHistory.test.mjs 5 tests (view filter, ordering, R-DUP and 30-day window across the boundary, legacy re-render folder); tests/automation_review_scheduled.sh 93/93. No clean RED for the legacy tests (code first).

- [x] **T10b Credential store in `.env` (D7)** (M)
  - Acceptance: a managed block, an atomic 0600 write under a lock, `AREVIEW_CRED_<HOST>_<USER>_PASS`
    keys, a value-free index, rotation updates the value, lines outside the block are never touched;
    `hand-login.sh` / `hand-setup.sh` take `env:` key refs; the fix `localRun` uses the case key;
    `credentials list|forget`; a grep test proves no value leaves the block.
  - Verify: `npx vitest run skills/automation-review skills/qa-wdio-fix-jobs`; `bash tests/automation_review_scheduled.sh`
  - Proof: combined run lib/credential-store + automation-review + qa-wdio-fix-jobs + qa-review + schedule 4220/4220; scheduled.sh 93/93. No captured RED. Not wired into execute yet (T5). Open: raw `evidence/_consoles/*.txt` and `report.html` Login line still hold a password (pinned by noLeak.test.mjs) — owner decision.

  - Proof T5/T6: automation-review + jenkins + qa-review + schedule + credential-store 324 files / 4181; scheduled.sh 99/99 (6 new round-gate checks); self-test incl. a round check. LIVE `run --profile grid --dry-run --no-judge` (Node 22.23): round `grid@11.6.1200.0167`, 5 parents, 0 pending, 2 stragglers, 5 excluded multijobs, 5 failing round builds → 5 cases (AGGrid_FitTo#393, AGGrid_Format#400, AGGrid_KeepOutlineState#380, CompoundGrid_E2E, NormalGrid_E2E), every case `view: Grid`, `pipeline: grid`; gather 25 s, whole run 26 s; `.env` mtime unchanged; nothing under output/automation-review/grid. Dead code removed: coveredByOthers, selectJobs, console child discovery. RED not captured for selfTest / roundHistory / roundGate / roundJobs. Gap: `.nvmrc` 22.13 ignores NODE_USE_ENV_PROXY, so the live path needs Node ≥ 22.21.

## Phase 3: Metrics writers
- [x] **T7 automation-review writes `failure_triage`, `review_run` and `script_fix` records** (L)
  - Acceptance: attempts come from the judge, judge-repair, rule, hand, hand-retry, fix and
    re-review rounds; the cost attribution sums to the run total; evaluation is updated on settling
    events; `--minutes` on `outcome add` and `approve`; the self-test asserts the files.
- [x] **T8 defect-verify writes `defect_verification` records** (M)
  - Proof: defect-verify + task-metrics 34 files / 377. Verdict from apply.json, else results.json (none → warning, no record); one `verify` attempt per read-ticket open, each costed by `costSession` over its window; cost report unchanged (still its own sessionLogs). platform_version null (no platform build in this skill).
- [x] **T9 `metrics backfill`** (M)
  - Acceptance: it covers existing runs, legacy ones included; `unavailable` where no transcript is
    left; nothing else in the run changes.

## Phase 4: Scorecard
- [x] **T11 The `taskmetrics` collect source; adopted skills are not priced from transcripts** (M)
- [x] **T12 Real `pipeline` dimension, an All-plus-per-pipeline breakdown for every areview metric
  and for cost, the `attempt` dimension, and the `platform-version` dimension and filter (CLI and
  `/api`)** (M)
- [x] **T13 `areview.tc-fail-frequency`** (M)
  - Acceptance: per pipeline and TC: failed rounds, rounds the job ran, the rate, the streak, the
    last class and the Jira link.
- [x] **T14 UI: pipeline column groups, TC frequency table, attempts column, and a platform-version
  input that takes a typed version or a known one** (M)
  - Verify: Playwright at desktop and mobile sizes → `output/playwright/`
  - Proof: scorecard 324 files / 3344; real browser (real ledger, read-only) 1440x900 + 390x844, no console errors, no mobile overflow; screenshots `output/playwright/2026-11-26-scorecard-pipeline/{desktop,mobile}-*.png`. Not shown with data: the version list (no platformVersion in the ledger yet) and cost/attempt cells (no task-metric rows yet; unit-tested). No recorded RED for the UI modules. Follow-up fix: legacy MultiJob parent rows no longer listed as TCs in the fail-frequency table (RED → GREEN).

  - Proof T11–T13: RED (new reader / breakdown / cost / tcFailFrequency tests failing on missing modules; 47 existing failing after the switch, ~40 rewritten to the task-metric rule); GREEN scorecard + task-metrics 332 files / 3453; self-test ok. Real ledger status (read-only): areview accuracy metrics identical to t0 with the cross-pipeline-only dedupe; adopted cost/time metrics now `SOURCE_NOT_COLLECTED:taskmetrics` until a collect with metrics files; new `areview.attempts-mean`, `retry-cost-share`, `human-minutes`; `areview.tc-fail-frequency` partial (47 TCs from legacy rows). `areview.cost-usd` = existing `cost.total:automation-review`. Also `lib/scorecard-ledger/lanes.mjs` gains `task-metric`. T14 must add UI wording for `NO_TASK_METRICS`.

## Phase 5: Docs, guard, verify
- [x] **T15 Docs and the adoption guard**
  - Acceptance: SKILL.md for automation-review (version 2.0.0, Metrics section), harness-scorecard and
    defect-verify; the AGENTS.md "Task metrics contract" rule; METRICS-CATALOG; the
    `lib/tests/taskMetricsAdoption.test.mjs` guard.
  - Proof T7/T9: RED attribute/evaluate module-not-found; GREEN automation-review + task-metrics 297 / 3607; self-test `metrics` check (one valid triage per case, one review_run, rule/judge attempts, judged cost `unavailable` when materialized); backfill byte-compare test; scheduled.sh 99/99. Not attributed: the `file` verb's session cost.
  - Proof T15: guard `lib/tests/taskMetricsAdoption.test.mjs` RED 5 failing → GREEN 7/7; AGENTS.md rule 7; SKILL.md Metrics sections for automation-review (v2.0.0, rounds, credentials, pipelines), defect-verify, harness-scorecard. Also fixed two repo guards the new tests tripped (unbounded spawn in credentials/refs.test.mjs; per-test spawn budgets in statusTcFailFrequency + refs tests).
  - Sweep: `npx vitest run lib skills/automation-review skills/harness-scorecard skills/defect-verify skills/jenkins skills/qa-wdio-fix-jobs` 1018 files / 12508 tests; both self-tests ok.
- [x] **T16 Live verification**
  - Proof (2026-11-26 ~16:30–16:50 CST, live Jenkins read-only, temp QA_SKILLS_MAIN_ROOT + publish dir, Node 25.8):
    - SC1: all five profiles run live: customapp / grid / libraryhome / reporteditor / subscription, each `<pipeline>@11.6.1200.0167`, 2–7 s each; multijobs only in `excluded`; stragglers listed (customapp 1, grid 2); every case `view` + `pipeline`.
    - SC2: grid fire 2 → `ROUND_PENDING` with alreadyReviewed 2 (two admin rebuilds building); subscription fire 2 → `ROUND_ALREADY_REVIEWED`.
    - SC3: `schedule due` not-due today (Thursday); round gate covered by unit tests + 6 scheduled.sh checks only.
    - SC4: 17 valid records (5 review_run, 12 failure_triage; `not-judged` attempts; `transcript` cost $0 for --no-judge).
    - SC5–7: scorecard collect taskmetrics+areview on the temp root: 17 task-metric rows; cost / attempts by pipeline (5 groups); `--platform-version 11.6.1200.0167` 12 TC rows, an older version 0; TC fail frequency 1/1 per TC.
    - SC9: 6 keys saved to a 0600 managed block in the temp `.env`, index has no password; scan of 239 output files: no value in metrics/, run.json, review-summary.json, registry, hand/ (pre-existing holders only: cases/*.json, raw consoles, copied spec constants, report.html Login line). Real `.env` mtime and real output/automation-review unchanged; temp root deleted.
  - Live bugs found and fixed (RED → GREEN each): de9c9d7bf clean round left no run; 1f11ecf07 live runs wrote no metrics (undecided cases skipped, review_run only with cases); ed35f0c84 TC frequency double-counted (task-metric rows lacked runId).
  - Not done: backfill on the real data root (writes metrics/ into real run folders: owner's call); a live judged run (needs agent dispatch) to show non-zero per-attempt cost. against SPEC criteria 1–9 (`run --profile grid --dry-run --no-judge`
  live, `npm test`), with evidence in `evidence/`.
