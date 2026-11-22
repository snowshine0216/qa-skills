# SPEC: RTT verify and Automation review — cost per step, automation-review only

Status: **draft for owner approval** (2026-11-22). Branch `harness-scorecard-verify-areview-cost` from `main` d979f44f3.
Area 1 (cost and time) of HANDOFF § Next, narrowed by the owner to two functions. Plan
`tasks/plan-verify-areview-cost.md`, checklist `tasks/todo-verify-areview-cost.md`.

## 1. Ask (owner, 2026-11-22)

1. **RTT verify:** its cost is lost. Verify runs come from `skills/defect-verify` (output
   `output/defect-verify/<KEY>/<run>/`). Track the tokens, time and money of each step: build-inclusion,
   strategy-test (browser confirm), the Jira comment and the rest.
2. **Automation review:** read only `output/automation-review`. Track every downstream cost: analyze
   (the review report), hand check, fix (and file). Stop reading the Grok bots' output. Remove the
   schedules from the dashboard. Defect filing still counts **every** AI-filed defect.

## 2. What the data shows (read-only, 2026-11-22)

### 2.1 RTT verify

- **The $0 on the live page is a stale server.** The live server (pid 60524) started 2026-11-21 13:31;
  #1247 (defect-verify rename: stamp skill `rtt-verify` → `defect-verify`) reached the primary checkout
  at 16:40. The 01:00 collect wrote `defect-verify` runs; the old server code looks for `rtt-verify`, so
  `cost.total:rtt-verify` = NO_SESSIONS, 0 / 14 runs covered. The current code served on a copy of the
  same ledger (port 8134) reads **$35.75 over 3 sessions, 9 / 14 runs covered**. A restart fixes the total.
- **What a restart does not fix:** each verify session handles several defects (554c3eab: 7 defects,
  $7.96; 6c048265: 6, $13.32; df5ecbea: 2, $14.47). A shared session pays no row
  (`settle/usage.mjs` gives a row cost only to a `single` session), so no defect and no step has a cost.
- **defect-verify already measures steps (#1247):** `run.sh step` writes `trace.jsonl`; `run.sh end` writes
  `cost_report.json` (`scripts/lib/verify/costReport.mjs`, `lib/cost/rollup.mjs`): per step (read-ticket,
  build-inclusion, case-list, approve-cases, browser-confirm, verdict, approve-verdict, comment, apply,
  "(between steps)") wall ms, human gate wait ms, tokens by model, USD. A shared session is cut to each
  run's own step windows; the browser-confirm subagent is matched by the run folder it names.
- **None of the 15 run folders on disk has `trace.jsonl` or `cost_report.json`**: every run predates #1247.
  Their stamps share one window per session, so they cannot be split per defect after the fact.

### 2.2 Automation review

- **Grok readers** (`readers/grok/**`, 2,624 lines; `readers/usage/grok*.mjs`; `collector/settle/fixJoin.mjs`)
  feed `review.*`, `hand.*`, `fix.*`, `fallback`, `misclassified`, `turnaround.hand-verdict`,
  `turnaround.fix-merge:fix`, the cost keys `fix` / `review` / `hand`, and the Grok half of the
  "automation PRs" count. Shared helpers live in `readers/grok/` and are imported elsewhere
  (`files.mjs` by the usage, areview and Jira readers and `ui/areviewEvidence.mjs`; `verdicts.mjs` by
  `readers/areview/facts.mjs`; `familyOfRef` by `metrics/dims.mjs`).
- **automation-review stages and their records:**

  | Stage | Session | Stamp today | Trace stages | Subagents (`meta.json` agentType) |
  |---|---|---|---|---|
  | Analyze (review report) | A | `automation-review` | gather, extract, rules, judge, synth, render, publish, handoff | automation-review-judge, automation-review-synth |
  | Hand check | B | `automation-review-hand` | hand, render | automation-review-hand |
  | File (Jira ticket) | C | **none** | — | — |
  | Fix (draft PR) | D | **none** (`handoff/fix/<slug>/fix-session.json` has a start, no session id) | — | — |

- **Scheduled sessions** (`scheduled.sh`, `claude -p --output-format json`) leave
  `logs/sessions/<profile>-<ts>-<A|B|C|D>.json` with reported `total_cost_usd`, `usage`, `modelUsage`,
  `duration_ms`, `duration_api_ms`, `subagent_stats`; `registry/schedule-log.jsonl` names the run and
  session letter. **Nothing reads them.** 5 such files (2026-11-19).
- **Interactive sessions** (2026-11-21): 069af238 (analyze, both profiles) and 7d12b435 (hand, 4 run
  folders, a 6-hour session in the primary checkout) read **NO_USAGE**: their transcripts have no
  `cost-state` line (written when a session ends), although they hold 233 and 2,587 usage lines and 56 and
  138 subagent files. Today's `cost.total:automation-review` = $134.63, 7 / 9 sessions reported.
- **Schedules on the page:** the Schedule panel (`ui/js/scheduleController.js`, `render/schedulePanel.js`,
  `styles/schedule.css`, `/api/schedule` → `ui/scheduleRoute.mjs`, `scheduleCli.mjs`, `scheduleApi.mjs`,
  which shells out to the automation-review CLI) and the metric `areview.on-schedule`
  (`metrics/onSchedule.mjs`, `readers/areview/scheduleRows.mjs`).
- **Defect filing:** `defect.count` and `defect.precision` read Jira (`ai-discovered` / `ai-filed`); the
  function split reads the Regression field. Neither needs a Grok file. automation-review's session C
  files with `ai-discovered`.

## 3. Rules

1. **One cost model for both functions: the step ledger.** A run's cost is the sum of its steps. A step
   has wall time, gate wait (a human's turn, never AI time), tokens by model, USD, and a source:
   `reported` (the runtime's own total for a session that is entirely this step) or `priced` (tokens ×
   the repo rate table `lib/run-trace/metrics/rateAuthority.mjs`, as of its date). See D1.
2. **A session's usage belongs to the run whose window holds it.** Main-transcript usage counts for a run
   only inside that run's stamp window, and for a step only inside that step's trace window. A subagent
   counts for the step its agentType names (judge and synth → analyze, hand → hand check,
   browser-confirm → its run when its first message names the run folder). Usage outside every window is
   "rest of session": listed with the session, never spend of the function.
3. **Every dollar on the page reconciles.** Per session: Σ steps + rest of session = session total
   (reported, or priced when the session has no reported total). The units panel shows the sum.
4. **Unknown is never 0.** A run with no step records reads "steps not recorded" with its session cost
   shown once, shared by its runs; an unpriced model nulls the USD it is in and is named.

## 4. Changes

### 4.1 RTT verify: cost per run and per step

- Reader `readers/skills/verifyRuns.mjs`: for each `output/defect-verify/<KEY>/<run>/`, read
  `cost_report.json` if present; else, if `trace.jsonl` exists, compute the same rollup at collect time
  (shared code, §4.4); else mark the run `STEPS_NOT_RECORDED`. Emits one `verify-run` row per run:
  key, run id, session id, steps, totals, source, the verdict from `apply.json` / `results.md`.
- Spend stays the session total (no change to `cost.total:rtt-verify`). The tab gains:
  - **Cost by step** table: step · runs · tokens · USD · AI time · gate wait (columns follow the existing
    `fnCost` table), with an "(between steps)" row and a "not recorded" row holding the shared legacy
    sessions.
  - Per run: an evidence-style row panel (steps of that run, reconciled to its session).
- `verify.*` and `cost.per-success:verify` use run cost where it is recorded and session spend
  otherwise (no change for the 15 legacy runs).

### 4.2 Automation review: read only automation-review

- Remove the `grok` source, `readers/grok/**`, Grok usage receipts, `fixJoin`, and every Grok-only metric
  (§2.2), after moving the shared helpers to neutral modules (`readers/shared/files.mjs`,
  `readers/areview/verdicts.mjs`, `metrics/dims.mjs` own copy of `familyOfRef`). Remove the cost keys
  `fix`, `review`, `hand` and, per D3, `fixdirect` from the Automation review tab.
- **Counts row:** "automation PRs" = draft PRs from automation-review fixes (`handoff/fix/*.result.json`
  `status: draft-pr` + `fix-opened` outcomes); "regression defects" unchanged (Jira).
- **Defect filing:** unchanged rules; every `ai-discovered` / `ai-filed` defect counts whoever filed it
  (Grok, automation-review session C, a person). Test: a Grok-era AI-filed defect still counts after the
  Grok reader is gone.

### 4.3 Automation review: cost per stage

- **Scheduled sessions:** reader `readers/areview/sessionLogs.mjs` joins `logs/sessions/*.json` to
  `schedule-log.jsonl` lines (profile, startedAt, session letter → runId). The whole session is one stage
  of one run: cost `reported`, AI time = `duration_api_ms`, wall = `duration_ms`.
- **Interactive sessions:** stamp + transcript windows (rule 2), steps from `trace/trace.jsonl`; priced
  per D1 when the transcript has no `cost-state`.
- **Stamps for file and fix (D5):** automation-review's `file` verb stamps `automation-review-file` in the
  run folder; `prepare-fix` / `finish-fix` stamp `automation-review-fix` in
  `handoff/fix/<slug>/receipts/` (start and end), so a fix's cost has an owner in both modes.
- **Tab:** "Cost by stage" table: analyze · hand check · file · fix, each with runs, tokens, USD, AI time;
  analyze is split into its trace stages (judge and synth carry most of it). Per run: the same table in the
  run's evidence panel. Cost keys become `areview` (analyze), `areviewhand`, `areviewfile`,
  `areviewfix`; success metrics: `areview.coverage`, `areviewhand.conclusive`, file = ticket filed or
  linked, fix = draft PR opened.

### 4.4 Shared code

The transcript usage parser and the step rollup move from `skills/defect-verify/scripts/lib/cost/` to
`lib/run-trace/usage/` (used by defect-verify and the scorecard; CLAUDE.md "lib/ if 2+ skills").
defect-verify keeps its behavior and tests; its imports change.

### 4.5 Schedules removed (D4)

Remove the Schedule panel, its controller, CSS, `/api/schedule` and its three server modules, and
`areview.on-schedule`. The scorecard keeps reading `schedule-log.jsonl` only to join scheduled session
cost (§4.3). automation-review's own `schedule` verbs are untouched.

### 4.6 Docs

METRICS-CATALOG (removed metrics, new cost keys, step ledger, D1 rule), answer-key amendment for the
owner to sign, defect-verify and automation-review SKILL.md lines for the new stamps, HANDOFF.

## 5. Out of scope

New feature test cost; Grok bot changes; deleting Grok rows from `ledger.sqlite` (they stay, unread);
reconstructing steps for the 15 legacy verify runs (D2); the deferred By model filter and pipeline drill
columns.

## 6. Decisions for the owner (recommendation first)

| # | Question | Recommendation |
|---|---|---|
| D1 | A step's USD needs pricing: `cost-state` gives one total per session. Allow `priced` USD (repo rate table, labelled "priced", reconciled to the reported total) for step splits and for sessions with no reported total? This amends "cost is reported only, never priced". | **Yes.** Without it no step has a dollar figure and 069af238 / 7d12b435 stay NO_USAGE. |
| D2 | The 15 verify runs before #1247: reconstruct steps from transcripts, or show session cost once as "steps not recorded"? | **Show as not recorded.** One window per session; any split would be a guess. |
| D3 | `fixdirect` (qa-wdio-fix-jobs runs started outside automation-review, `output/qa-wdio-fix-jobs`): drop from the Automation review tab? | **Drop.** "Only automation-review output"; fixes it starts are counted through `handoff/fix/`. |
| D4 | "Remove the schedules": the Schedule panel and `/api/schedule` only, or also `areview.on-schedule`? | **All three.** The metric only checks the schedule. |
| D5 | Add `automation-review-file` and `automation-review-fix` stamps to automation-review so file and fix cost have an owner in interactive runs? | **Yes** (small change in the skill; scheduled runs already have session JSON). |
| D6 | Grok-era metrics leave the page (`review.*`, `hand.*`, `fix.*`, `fallback`, `misclassified`, the Grok turnarounds, the Grok PR split). | **Yes**, with an answer-key amendment. |

## 7. Acceptance (real check on a scratch copy of the live data)

- RTT verify: Spend $35.75 over 3 sessions (until new runs); every legacy run reads "steps not recorded";
  a fixture run with `trace.jsonl` gives per-step rows that sum to its share of the session.
- Automation review: no Grok source in `collect` output; every 2026-11-19 scheduled session paid from its
  session JSON; 069af238 and 7d12b435 priced per D1 and split by run and stage; Σ stages + rest of session
  = session total for each; no Schedule panel; AI-filed defect count unchanged against Jira.
- Gate: `npx vitest run skills/harness-scorecard skills/defect-verify skills/automation-review lib/run-trace lib/run-receipt lib/tests/noBridgeSelector.test.mjs`
  green; desktop + 390 px screenshots of both tabs, 0 console errors.
