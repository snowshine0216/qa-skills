# SPEC: RTT verify, Automation review and Automation fix — cost per step, automation-review only

Status: **approved by the owner 2026-11-22** (every decision in §6). Branch `harness-scorecard-verify-areview-cost` from `main` d979f44f3.
Area 1 (cost and time) of HANDOFF § Next, narrowed by the owner to two functions. Plan
`tasks/plan-verify-areview-cost.md`, checklist `tasks/todo-verify-areview-cost.md`.

## 1. Ask (owner, 2026-11-22)

1. **RTT verify:** its cost is lost. Verify runs come from `skills/defect-verify` (output
   `output/defect-verify/<KEY>/<run>/`). Track the tokens, time and money of each step: build-inclusion,
   strategy-test (browser confirm), the Jira comment and the rest.
2. **Automation review:** read only `output/automation-review`. Track every downstream cost: analyze
   (the review report), hand check, fix (and file). Stop reading the Grok bots' output. Remove the
   schedules from the dashboard. Defect filing still counts **every** AI-filed defect.

**Owner answers (2026-11-22):**
- D3: the Automation review tab keeps **only review metrics**. Fixes get their own **Automation fix**
  tab with its cost, fed by fixes made both inside automation-review and by `qa-wdio-fix-jobs` directly.
- D5: yes, add the stamps.
- D6: do not drop the Grok-era metrics; **adapt them to automation-review**.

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

### 2.3 Fixes (both modes)

| | Direct `qa-wdio-fix-jobs` | Inside automation-review (`--mode approved-draft --case`) |
|---|---|---|
| Run folder | `output/qa-wdio-fix-jobs/<run>/` (context/, work/, evidence/, ci/) | `<run>/handoff/fix/<slug>/` (manifest.json, fix-session.json, context/, work/ with worktree, candidate, local_runs, safety_scan, draft_gate, publish JSON) + `<slug>.result.json` |
| Stamp | `qa-wdio-fix-jobs` on validate, pr-body, candidate, publish, local-run only (`scripts/lib/stamp.sh`); 5 folders have one | **none**: `qa_wdio_fix_run_dir` reads only `--run-dir` / `--plan`, which `--case` mode does not pass |
| Step records | none | none (`fix-session.json` has a start, no session id) |
| PR | only in `PR.md` prose | `fix-opened` outcome + `result.json` `status: draft-pr`; **0 so far** (2 fixes on 2026-11-21, both `failed`) |
| Scorecard today | `fixJobs.mjs` rows, `fixJoin` splits Grok vs direct, `fixdirect.*` | not read |
| Session cost | the stamping session (shared across folders) | scheduled: `logs/sessions/*-D.json` (none yet); interactive: none (the 2026-11-21 fixes ran inside hand session 7d12b435 with `implementer` subagents, not `automation-review-fix`, so they cannot be told apart) |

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

### 4.2 Automation review tab: review metrics only, adapted from Grok (D3, D6)

Remove the `grok` source, `readers/grok/**`, Grok usage receipts and `fixJoin`, after moving the shared
helpers to neutral modules (`readers/shared/files.mjs`, `readers/areview/verdicts.mjs`, `familyOfRef` into
`metrics/dims.mjs`). Each Grok metric maps to its automation-review form:

| Grok metric | automation-review metric | Change |
|---|---|---|
| `review.coverage` | `areview.coverage` | exists |
| `review.prod-precision` | `areview.prod-precision` | exists; settle evidence adapted (below) |
| `review.unchecked-prod` | `areview.unchecked-prod` | exists |
| `review.prod-recall-observed` | `areview.prod-recall-observed` | exists; evidence adapted |
| `misclassified` | `areview.misclassified` | exists; evidence adapted |
| `hand.conclusive` | `areviewhand.conclusive` | exists |
| `hand.product-precision` | `areviewhand.product-precision` | exists |
| `hand.product-recall-observed` | `areviewhand.product-recall-observed` | exists; evidence adapted |
| `fallback` | **new** `areview.fallback` | failed TCs whose first call is NOT ASSESSED or whose hand check ended BLOCKED, INCONCLUSIVE or ENV HOLD ÷ failed TCs |
| `turnaround.hand-verdict` | **new** `turnaround.hand-verdict:areview` | run created → hand verdict, per checked TC (median, p75) |
| `fix.*`, `fixdirect.*`, `turnaround.fix-merge:*` | Automation fix tab (§4.3) | moved |

- **Settle evidence adapted:** "Fix Bot bounce" becomes a bounce from either fix origin (a fix run that
  stops because the failure is product: qa-wdio-fix-jobs disposition, or an automation-review fix result
  naming product); "a script fix that stayed green 14 days" reads fixes from both origins; "a later hand
  revision of the review page" (Grok pages only) is dropped. The `grok-*` optional sources leave
  `areview.*`; `qa-wdio-fix-jobs` and a new `areview-fix` source take their place.
- Kept on the tab: the other `areview.*` and `areviewhand.*` metrics, `defect.precision`, `defect.count`
  (every `ai-discovered` / `ai-filed` defect, whoever filed it: Grok, automation-review session C, a
  person; a Grok-era AI-filed defect still counts after the Grok reader is gone), `duration.per-run:areview`.
- Removed: `areview.on-schedule` (D4); the "automation PRs" count moves to the fix tab.
- Titles drop the "automation-review:" prefix on this tab (ids unchanged, history kept).

### 4.3 Automation fix tab (new function `automation-fix`, D3)

- **Units:** one fix episode per TC attempt, from both origins:
  - `direct`: `output/qa-wdio-fix-jobs/<run>/` (existing `fixJobs.mjs` rows, Grok matching removed);
  - `areview`: new reader `readers/areview/fixes.mjs` over `handoff/fix/<slug>/work/*.json`,
    `<slug>.result.json` and `fix-opened` outcomes (PR, plan, local runs, safety scan, draft gate, proposals).
  The two folders never overlap (approved-draft runs live under `handoff/fix/`).
- **Metrics** (the old `fix.*` definitions over both origins, breakdown by origin; ids `fix.*` reused,
  `fixdirect.*` retired, see D8): `fix.success`, `fix.precision`, `fix.false-fix`, `fix.unauthorized`,
  `turnaround.fix-merge`. automation-review endings: `draft-pr` follows the PR (merged and green 14 days =
  success; the 14-day abandon rule applies to an unmerged draft), `failed` = a failed fix, `proposal-only`
  is left out of `fix.success` and gets a "Why was this fix only a proposal?" card in Needs your input
  (free-text reason in `corrections.jsonl`, shown on the episode and in a "proposal only" count; D7).
- **Counts row:** fixes attempted, draft / PRs opened, merged, by origin.
- **Cost by step** (both origins share step names): agent work (plan and edits), validate, scan,
  candidate, local runs, publish, record. Columns as §4.1; per-episode panel.
- **Capture (to add):**
  1. `qa-wdio-fix-jobs`: in `--case` mode resolve the run folder from the case
     (`handoff/fix/<slug>/`, `lib/approved/context.mjs`), so stamps land there; stamp `worktree` and `scan`
     too; `stamp.sh` appends a `trace.jsonl` step record (verb, open/close, exit) next to each stamp. Never
     fails a verb, never writes stdout.
  2. automation-review `prepare-fix` (start) and `finish-fix` / `settle-fix` (end) stamp
     `automation-review-fix` in `handoff/fix/<slug>/receipts/`: the whole fix window, agent work included
     (D5). `fix-record` writes the PR into `result.json` (already) and direct `publish` writes `publish.json`
     with the PR URL (direct folders hold it only in `PR.md` today).
  3. Scheduled session D: `logs/sessions/*-D.json` is the reported total for that one case (§4.4).
  4. A dispatched `automation-review-fix` subagent counts for its case by agentType + the case id in its
     first message.
- **Not recoverable:** the two 2026-11-21 automation-review fixes (no stamp, no fix subagent): shown with
  "cost not recorded".

### 4.4 Automation review: cost per stage

- **Scheduled sessions:** reader `readers/areview/sessionLogs.mjs` joins `logs/sessions/*.json` to
  `schedule-log.jsonl` lines (profile, startedAt, session letter → runId). The whole session is one stage
  of one run: cost `reported`, AI time = `duration_api_ms`, wall = `duration_ms`. Letter D goes to the fix
  tab.
- **Interactive sessions:** stamp + transcript windows (rule 2), steps from `trace/trace.jsonl`; priced
  per D1 when the transcript has no `cost-state`.
- **File stamp (D5):** the `file` verb stamps `automation-review-file` in the run folder.
- **Tab:** "Cost by stage": analyze (split by trace stage: gather … judge, synth … publish) · hand check ·
  file, each with runs, tokens, USD, AI time; per-run panel. Cost keys `areview`, `areviewhand`,
  `areviewfile` (success: `areview.coverage`, `areviewhand.conclusive`, ticket filed or linked). Fix cost
  keys `fixareview`, `fixdirect` live on the fix tab (success `fix.success`).

### 4.5 Shared code

The transcript usage parser and the step rollup move from `skills/defect-verify/scripts/lib/cost/` to
`lib/run-trace/usage/` (used by defect-verify and the scorecard; CLAUDE.md "lib/ if 2+ skills").
defect-verify keeps its behavior and tests; its imports change.

### 4.6 Schedules removed (D4)

Remove the Schedule panel, its controller, CSS, `/api/schedule` and its three server modules, and
`areview.on-schedule`. The scorecard keeps reading `schedule-log.jsonl` only to join scheduled session
cost (§4.4). automation-review's own `schedule` verbs are untouched.

### 4.7 Docs

METRICS-CATALOG (Grok → automation-review mapping, new `areview.fallback` and
`turnaround.hand-verdict:areview`, the `automation-fix` function, cost keys, step ledger, D1 rule),
answer-key amendment for the owner to sign, defect-verify, automation-review and qa-wdio-fix-jobs SKILL.md
lines for the new stamps and trace, HANDOFF.

### 4.8 Run-cost rows (the contract T1, T9 and T13 share)

Collected by `readers/usage/runCost.mjs` (I/O at the reader edge, pure core in `readers/usage/runCostCore.mjs`)
for every session stamped by `defect-verify`, `automation-review`, `automation-review-hand`,
`automation-review-file`, `automation-review-fix` or `qa-wdio-fix-jobs`. Session totals stay on the
`session-usage` rows; run-cost rows only split them.

```text
row id   run-cost:<runtime>:<sessionId>:<runDir>        lane run-cost
facts    skill, runDir, sessionId, window {start, end}   (the run's stamp window in this session)
         stepsFrom  'cost-report' | 'trace' | 'none'     (defect-verify cost_report.json, a trace file, nothing)
         steps[]    { name, status, wallMs, gateWaitMs, tokens{input,output,cacheRead,cacheCreation},
                      byModel{model:{tokens,usd}}, usd, usdSource 'reported'|'priced'|null, subagents }
         totals     { wallMs, gateWaitMs, tokens, usd, usdSource, unpricedModels[] }
         sharedWith [runDir…]                            (runs whose windows overlap this one; usage in the overlap
                                                          goes to a "(shared)" step on each, never counted twice:
                                                          the overlap is listed once per session)
```

- **Where usage goes:** a subagent belongs to the run whose folder its first user message names; else to
  the run whose window holds its first line; else to "rest of session". Main-thread usage belongs to the
  run whose window holds it. Inside a run, usage goes to the trace step whose window holds it; a subagent
  of a known agentType goes to that type's step (automation-review-judge → judge, -synth → synth,
  -hand → hand, -fix → agent work; defect-verify's browser-confirm rule stays).
- **Trace files:** defect-verify `<run>/trace.jsonl`, automation-review `<run>/trace/trace.jsonl`,
  qa-wdio-fix-jobs `<run>/trace.jsonl` (T11). Same record shape, parsed by the shared `stepsFromTrace`.
- **USD:** `reported` when the session is wholly this run (one run, no rest of session) and has a
  reported total; else `priced` (D1, rate table `as_of` kept). A session with no `cost-state` gets a priced
  total on its `session-usage` row (`costSource: 'priced'`) only when it is stamped by one of the skills
  above; other functions' sessions are unchanged.
- **Reconciliation:** per session, Σ run totals + "(shared)" once + rest of session = session total; the
  units panel shows the three parts.

## 5. Out of scope

New feature test cost; Grok bot changes; deleting Grok rows from `ledger.sqlite` (they stay, unread);
reconstructing steps for the 15 legacy verify runs (D2); the deferred By model filter and pipeline drill
columns.

## 6. Decisions

| # | Question | Answer |
|---|---|---|
| D1 | Allow `priced` USD (repo rate table, labelled, reconciled to the reported total) for step splits and for sessions with no reported total? Amends "cost is reported only, never priced". | **Owner: yes** |
| D2 | The 15 verify runs before #1247: "steps not recorded", session cost shown once. | **Owner: yes** |
| D3 | Fixes | **Owner:** own Automation fix tab, both modes (§4.3) |
| D4 | Remove the Schedule panel, `/api/schedule` and `areview.on-schedule`. | **Owner: yes** |
| D5 | Stamps for file and fix | **Owner: yes** |
| D6 | Grok-era metrics | **Owner:** adapt to automation-review (§4.2) |
| D7 | An automation-review fix that ends `proposal-only` | **Owner:** left out of `fix.success`; a Needs your input card asks the owner for the reason (free text, `corrections.jsonl`), shown on the episode |
| D9 | A resumed session's cost-state covers only its last process (554c3eab: reported $7.96 from 05:20, full transcript prices at $35.35 from 02:16). Price such sessions, and sessions with no cost-state, over all their usage — for every function? | **Owner (2026-11-22): yes, every function, New feature test included.** Rates verified against Claude Code's reported costs (Opus 5.5 $4/$20, cache read $0.20, writes ×1.25 5m / ×2 1h) |
| D8 | Reuse the ids `fix.*` for the merged two-origin family, retire `fixdirect.*` | **Owner: yes** |

## 7. Acceptance (real check on a scratch copy of the live data)

- RTT verify: Spend $35.75 over 3 sessions (until new runs); every legacy run reads "steps not recorded";
  a fixture run with `trace.jsonl` gives per-step rows that sum to its share of the session.
- Automation review: no Grok source in `collect` output; only review metrics on the tab, `areview.fallback`
  and `turnaround.hand-verdict:areview` present; every 2026-11-19 scheduled session paid from its session
  JSON; 069af238 and 7d12b435 priced per D1 and split by run and stage; Σ stages + rest of session =
  session total for each; no Schedule panel; AI-filed defect count unchanged against Jira.
- Automation fix: direct episodes as `fixdirect.*` showed before (same k / n, origin direct); the two
  2026-11-21 automation-review fixes present as `failed` with "cost not recorded"; a fixture `--case` run
  writes stamps and `trace.jsonl` into `handoff/fix/<slug>/` and gets per-step cost.
- Gate: `npx vitest run skills/harness-scorecard skills/defect-verify skills/automation-review skills/qa-wdio-fix-jobs lib/run-trace lib/run-receipt lib/tests/noBridgeSelector.test.mjs`
  green; bash tests for `stamp.sh`; desktop + 390 px screenshots of the three tabs, 0 console errors.
