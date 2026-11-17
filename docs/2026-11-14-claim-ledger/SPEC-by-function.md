# Spec Delta: harness-scorecard organised by function (V3)

Status: approved by the owner (2026-11-16); amended with the owner's answers of 2026-11-17 (§8)

Builds on Stage 1 (`METRICS-CATALOG.md`) and Stage 2 (`SPEC-stage-2-receipts.md`, shipped as
#1206). Only what changes is written here; everything else is inherited, including the Stage 2
"Never" list (never price or estimate cost, never store prompt or message text, never shell out
to claude/codex, never edit `corrections.jsonl`, never change the proxy).

## Objective

The owner wants to read the scorecard by **what the AI does for QA**, not by which skill ran:

1. **Automation review:** how the daily automation pipeline performs: product issue
   classification, product issue confirmation, automation script fixing, defect filing.
2. **RTT verify:** how verification of resolved defects goes: fix-confirm precision and fallback.
3. **New feature test:** how new-feature testing goes: test plan coverage, test run detection,
   **new-feature automation (qa-wdio-author)**, escaped issues.
4. For every function: **all cost details, time taken and the model used**.
5. A **per-feature breakdown** in every function.

The owner also asked for the dashboard address: it is `http://127.0.0.1:8126/` (loopback only),
started with `bash skills/harness-scorecard/scripts/run.sh serve` from the primary checkout. The
server isn't scheduled; only `collect` is (§ New behavior 7).

**Owner answers (2026-11-16):**
- Time taken = **both** the AI's own run time and the turnaround through each function.
- Layout = **function tabs**: Overview, Automation review, RTT verify, New feature test.
- A session that ran several skills of the **same function** counts toward that function's
  cost; per-skill cost still leaves it out (no split is guessed).
- Feature = the **Jira key** already in the ledger (no new Jira reads for features).

**Owner answers to the open questions (2026-11-16, round 2):**
- Defect → TC: the defect ticket should name the TC. Link on that; where a ticket names none,
  show it on the scorecard so the owner can update the ticket (§2 Defect filing).
- Legacy `TC12345_nn` ids: no map; they stay in "(no feature key)".
- The bots run on this Mac, so their runs land in the primary checkout. Their instructions are
  told to write down the evidence (§3).
- Whether Grok receipts carry `apiDurationMs`: verify on 2026-11-17, after the first receipt.

## Current behavior

- One page: per-skill scorecard (success / precision / recall), Stage 2 cost columns, a "By
  model" view, breakdown by project / view / job / model / week, pipeline, fix, drill-down,
  review queue and data coverage.
- Cost is per skill only. A session stamped by two skills is `shared-cross-skill` and counts for
  no skill (`SPEC-stage-2-receipts.md` §4.3).
- No time metric. No feature dimension. Defects carry `workflow` (pipeline / qa-test-run /
  other), but the pipeline join finds none today (66 other, 1 qa-test-run). The ledger keeps no
  ticket text, so a TC named in a ticket isn't seen.
- fix-confirmation (RTT verify) writes no session stamp, so RTT has no cost.

## New behavior

### 1. Function tabs

The top bar gets four tabs. The time span (presets **and the custom From / To range**), the
filter chips and **Refresh now** stay global, keep working as they do today, and apply to every
tab. The span and filters live in the URL query (`?from=&to=&feature=`), so they survive a tab
switch, a reload and a shared link (owner 2026-11-16).

| Tab | Shows |
|---|---|
| **Overview** | One card per function: 2-3 headline numbers, spend, active time, turnaround, models. Then the review queue and data coverage (moved here, unchanged) |
| **Automation review** | Sections: Classification, Confirmation, Script fixing, Defect filing; then Cost · time · model; then **By pipeline** (pipeline → Jenkins job → TC) |
| **RTT verify** | Fix-confirm precision, fallback, coverage; then Cost · time · model; then **AI-verified defects** (one row per defect) |
| **New feature test** | Sections: Test plan, Test run, Automation (qa-wdio-author), Escapes; then Cost · time · model; then By feature |

**Owner changes after the first prototype (2026-11-16):** Automation review has no feature
table; it breaks down by pipeline, then job, then TC. RTT verify has no feature table; it lists
the AI-verified defects. The per-feature table stays only on New feature test.

### 2. Function → metric map (existing ids unless marked **new**)

| Function | Section | Metrics |
|---|---|---|
| Automation review | Classification (Review Bot) | `review.coverage`, `review.prod-precision`, `review.prod-recall-observed`, `misclassified`; guardrail `review.unchecked-prod`; `fallback` |
| | Confirmation (Test Bot) | `hand.conclusive`, `hand.product-precision`, `hand.product-recall-observed` |
| | Script fixing | `fix.success`, `fix.precision` (Grok Fix Bot); `fixdirect.success`, `fixdirect.precision` (qa-wdio-fix-jobs); guardrails `fix.unauthorized`, `fix.false-fix` |
| | Defect filing | `defect.precision`, `defect.count` with `workflow = pipeline` |
| RTT verify | Verify | `verify.precision` (fix-confirm precision), **`verify.fallback`** = `ai-verify-blocked` ÷ (pass + fail + block) (SPEC-verify-labels), `verify.coverage` |
| New feature test | Test plan | `plan.approved`, `plan.coverage` (precision, recall) |
| | Test run | `run.detection` (precision, observed recall), `defect.precision` with `workflow = qa-test-run`, `defect.discovery-coverage` |
| | Automation | `author.merged`, `author.first-ci-green`, `author.contract-coverage` |
| | Escapes | `escape.rate`; Stage 3 (SPEC-stage-3): **`escape.recall`** (against escapes), **`escape.by-step`**, **`escape.by-code`** |

`verify.fallback` is the complement of `verify.decided` (as `fix.false-fix` is of
`fix.precision`), named for the owner's word.

**Defect filing join: the TC named in the ticket (owner 2026-11-16).**
- The Jira reader also fetches `summary` and `description` for the AI-claimed defects it already
  reads (`ai-discovered` / `ai-filed`). It keeps **only the TC ids found** in that text
  (`facts.tcIds`, matched by `TC\d{4,}(_\d+)?` and `<KEY>-\d+_\d+`), never the text itself.
- A defect is `workflow = pipeline` when one of its `tcIds` is a `pipeline-tc` row in the ledger.
  The current workflow rules still apply first; this only adds pipeline evidence.
- Automation review's Defect filing section ends with **"AI defects with no TC in the ticket"**:
  every AI-claimed defect still `workflow = other` after the join, with key, created date,
  status and resolution. It is a to-do list for the owner: once the ticket names its TC, the next
  collect links it. A ticket naming a TC that isn't in the ledger is listed too, as
  "TC not found: <id>". A defect already linked as `qa-test-run` is not listed.
- **Survey, 2026-11-16 (read-only GETs, ids only):** 7 of the 28 AI-claimed defects name a TC.
  6 of them match pipeline TCs: BCDA-12051, BCFR-6485, BCIN-10431, BCIN-10526, BCIN-10706 and
  CGWI-9036. BCIN-10705 names `BCIN-10482_16`, which isn't in the ledger. The other 21 name no TC;
  one of those (BCIN-10815) is already linked as `qa-test-run`.

Skill keys by function (for cost, time and model):

| Function | Skill keys (stamp skill) |
|---|---|
| Automation review | `review` (grok-review-bot), `hand` (grok-test-bot), `fix` (grok-fix-bot), `fixdirect` (qa-wdio-fix-jobs) |
| RTT verify | **`verify`** (fix-confirmation; success = `verify.decided` pass) |
| New feature test | `plan` (qa-test-plan), `run` (qa-test-run), `author` (qa-wdio-author) |

### 3. Cost per function

- Per skill: the Stage 2 columns stay as they are (`cost.coverage`, `cost.per-success`,
  `tokens.per-success`, `cost.per-run`), plus the new **`verify`** skill key.
- **New `cost.total:<function>`**: the reported USD of every eligible session whose stamped
  skills **all belong to that function**. This includes a session that ran two skills of one
  function, e.g. an orchestrator session that ran qa-test-run then qa-wdio-author (owner
  2026-11-16). A session whose skills span functions still counts for none and is listed as
  "shared across functions" with its USD. Coverage, partial state and `RECEIPTS_SINCE` follow
  Stage 2 unchanged.
- **New stamp:** fix-confirmation writes a session stamp in its per-defect run folder (the same
  `lib/run-receipt/stamp.mjs`, best effort, never changing the skill's exit code). Its session
  pays for the verify rows of the defect keys it stamped.
- **qa-wdio-author through the bots:** the QA-Automation-Author Bot (`bots/`) runs qa-wdio-author
  on the active code engine. The existing stamp already names Claude, Codex and Grok sessions.
  A Cursor session has no id the stamp can read; it is stamped `unknown` and shown as "runtime
  not covered: cursor", never guessed.
- **Bots write down the evidence (owner 2026-11-16).** The bots run on this Mac. Each bot file in
  `bots/` gains one `Evidence:` line:
  - Plan, Test, Automation-Author and Fix bots: after the skill finishes, check that the run
    folder has the skill's session stamp. If it is missing (e.g. on Cursor), write
    `evidence.json` there with the engine, the session id if the engine shows one, the model,
    and the start and end times. Never invent a value the engine doesn't show.
  - Jira Bot: put the TC id(s) of the finding in the defect description, so the ticket names
    its TC (the join above).
  - Orchestrator: record which engine each dispatch used.
  - The scorecard reads `evidence.json` like a stamp. Without a session id it is shown as
    "runtime not covered" with the engine name, never priced.

### 4. Time taken (both kinds)

**AI run time (reported only, like cost):**
- **New `time.active-per-success:<skill>`** and **`time.active-per-run:<skill>`**: the session's
  *active* time ÷ successes or runs, over the same eligible sessions as cost.
  - Claude Code: `totalAPIDuration + totalToolDuration` from the same `cost-state` record the
    cost comes from (already read; two more numbers kept).
  - Grok: `apiDurationMs` from the bot's `grok usage` receipt, if present (verify on
    2026-11-17; until then Grok time is `TIME_NOT_REPORTED`).
  - Codex: not reported → `TIME_NOT_REPORTED`, like `COST_NOT_REPORTED`.
  - Session wall time (`totalDuration`) is **not** used: it includes time waiting on a human.
- **New `time.active-total:<function>`**: same membership rule as `cost.total:<function>`.

**Turnaround (from ledger dates; median days with p75 and n, settled units only):**

| Function | New id | From → to | Dates present today? |
|---|---|---|---|
| Automation review | `turnaround.hand-verdict` | review day → hand report day | review day yes; hand report day **not kept** (reader keeps it, task 3) |
| Automation review | `turnaround.fix-merge:fix`, `:fixdirect` | first fix attempt → PR merged | yes (`attempts[0]`, `mergedAt`) |
| RTT verify | `turnaround.verify` | defect resolved → verify label | yes (`resolutiondate`, `labelAt`) |
| New feature test | `turnaround.author-merge` | author run → PR merged | run date yes; merge date **not kept** on author rows (task 3) |
| New feature test | `turnaround.plan-approve` | plan started → approved | **no approval date** → deferred unless task 1 finds one |

A turnaround metric exists only where both dates are recorded. Missing dates give
`unavailable` with the reason, never an estimate.

### 5. Model used

Each function's Cost · time · model block lists the models per skill (from the row `model`,
which Stage 2 fills from usage, else declared). The existing "By model" view gains a function
filter. `mixed` and "no model" stay as Stage 2 defines them.

### 6. Breakdowns: by pipeline, verified defects, by feature

**Automation review → By pipeline.** A pipeline is a daily report family (Afternoon, Report
Editor: the `afternoon` / `reporteditor` family already used for Grok receipts). Each pipeline
row shows failed TCs, triaged, prod precision, hand conclusive, fix success and spend; it opens
into its Jenkins jobs (same columns), and a job opens into its failed TCs: TC id, review day,
first call, hand verdict, Jira key or PR, and outcome. Built from the existing `pipeline-tc` and
`fix` rows and the existing TC drill-down data; no new reads.

**RTT verify → AI-verified defects.** One row per defect carrying `ai-verify-pass`,
`ai-verify-failed`, `ai-verify-blocked` or a legacy label in the span: defect key, resolved date,
AI verify date, AI result (pass / failed / blocked), and outcome (held 30 days, reopened within
30 days, 30-day window open, still reproduces for a fail, or fell back to a human with the block reason when the AI comment gives one).
From the existing `verify` and `defect` rows.

**New feature test → By feature.** The rest of this section.

- **New dimension `feature`** on the new-feature lanes (and kept on every lane for the filter
  chips), derived from fields already in the ledger:

  | Lane | Feature key |
  |---|---|
  | pipeline-tc, fix | the Jira-key prefix of the TC id (`BCIN-9416_12` → `BCIN-9416`) |
  | plan-scenario, author-pr | `facts.key` |
  | run-finding, escape | `facts.feature` |
  | defect, verify | each of `facts.featureKeys` (a defect on two features counts in both rows of the table, once in totals) |
  | session-usage | the features of the rows it paid for |

- A row with no key goes to **"(no feature key)"**. On new-feature lanes this is rare (plans,
  runs and author PRs all carry a key). Pipeline TCs often have none (537 of 1,019), which is one
  reason Automation review breaks down by pipeline instead.
- The New feature test tab ends with a **By feature** table: one row per feature with plan
  recall, run precision, author merged, contract coverage, escapes, spend, active time and models;
  sorted by unit count; "Filter to this" applies the feature to the whole page. `feature` is also
  added to the breakdown "Split by" list and to the filter chips.

### 7. Dashboard address, refresh and where data lives

- The header shows the address and a one-line hint (`run.sh serve` from the primary checkout).
  Making the server a scheduled service is out of scope.
- **Data always lives in the primary checkout** (`output/harness-scorecard/ledger.sqlite`),
  whichever checkout runs `collect` or `serve` (this is already true today; the page says so next
  to Refresh now).
- Refresh: the page's **Refresh now** button, or `bash skills/harness-scorecard/scripts/run.sh
  collect` from the primary checkout; the schedule runs the same collect at 09:00 and 15:00.

### 8. Owner answers of 2026-11-17 (amendment)

- **Defect workflow from the Jira Regression field.** The Jira reader also fetches `Regression`
  (`customfield_10040`, found by name) and stores only a fixed value: `yes` (Yes), `new-feature`
  (Found by new feature testing), `no`, `other` or null. After the existing joins (pipeline TC
  key, run finding, TC named in the ticket), Regression = Yes places a defect on Automation review
  (`workflow = pipeline`) and Found by new feature testing on New feature test
  (`workflow = qa-test-run`). Each defect records `workflowBasis` (`pipeline-tc`, `run`,
  `ticket-tc`, `regression-field` or null). This replaces the prototype's "workflow unknown":
  on 2026-11-17 the 30 AI-claimed defects read Yes 12, new feature 17, No 1, not set 0.
- **Headline counts** on each Overview card and at the top of each tab (they follow the span and
  filters):
  - Automation review: pipeline runs reviewed (daily report × pipeline, from summary TCs; with
    jobs and failed TCs), regression defects found by AI (`ai-discovered` and Regression = Yes),
    hand repros done (TCs with a hand verdict), automation PRs submitted (distinct fix PRs; Grok
    Fix Bot and qa-wdio-fix-jobs).
  - RTT verify: defects verified pass, verified failed, verified blocked (SPEC-verify-labels).
  - New feature test: features with an approved plan, features tested with qa-test-run (one run
    row per run, never a metric or cost unit), defects found by AI (`ai-discovered` and
    Regression = Found by new feature testing).
- **Defect lists.** Automation review → Defect filing lists the AI regression defects (Regression
  = Yes) and keeps the no-TC to-do: Yes defects placed only by the Regression field still need
  their TC written in the ticket; new-feature defects need no pipeline TC. New feature test →
  Test run lists the new-feature defects. Both show every AI claim split by the Regression field.
- **Jira links.** Every defect key on the function tabs links to
  `https://strategyagile.atlassian.net/browse/<KEY>` (new tab).
- **RTT verify cost.** The Jira Bot (strategy-test) applies the `ai-verify-*` label and the
  QA-Test Bot tests. Each writes `output/rtt-verify/<KEY>/<yyyymmddThhmmZ>-<bot>/receipts/
  evidence.json` (skill `rtt-verify`); an `rtt-verify` run pays for that defect's verify row. This
  replaces the fix-confirmation stamp in §3.

## Success criteria

1. The page opens on Overview with four tabs; each function tab shows exactly the metrics in §2,
   and every number recomputes for the time span and filters, as today.
2. `verify.fallback` = 1 − `verify.decided` on the real ledger.
3. `cost.total:new-feature-test` counts a session stamped by qa-test-run and qa-wdio-author; the
   same session still counts for neither skill's `cost.per-success`. A session stamped by
   qa-wdio-fix-jobs and qa-test-plan counts for no function and is listed as shared.
4. A fix-confirmation run writes a stamp; its session's USD reaches `cost.per-success:verify`.
5. Claude active time = `totalAPIDuration + totalToolDuration` of the same record the cost came
   from; Codex shows `TIME_NOT_REPORTED`.
6. Each turnaround metric equals a hand count on the answer-key fixtures (amendment for owner
   sign-off); metrics without both dates are `unavailable` with a reason.
7. `feature` resolves on every lane per §6; Automation review's pipeline → job → TC counts add
   up to the tab's own totals; RTT lists every AI-verified defect in the span; a custom From / To
   range survives a tab switch and a reload (URL query).
8. Defect filing: on the real ledger, the 6 surveyed defects become `workflow = pipeline`, and
   the "no TC in the ticket" list shows 21 (20 with no TC, 1 with a TC not found).
   `defect.precision` over all workflows is unchanged; only the workflow split moves.
9. Bots: each `bots/*.md` has its `Evidence:` line. A test run folder holding only
   `evidence.json` (no session id) shows "runtime not covered: <engine>".
10. **Must not change:** every existing metric value, the answer-key numbers, Stage 2 per-skill
   cost values, ledger rows already written (new facts may add fields; digests change once).
11. Browser: desktop, mobile and dark mode for each tab; 0 console errors, no sideways scroll,
   English only; evidence in `output/playwright/harness-scorecard/f-*.png`.

## Boundaries (deltas only)

- **Always:** keep `METRICS-CATALOG.md` the source of truth: add the new ids there before code;
  keep the forbidden-machinery gate green.
- **Ask first:** any new Jira or GitHub call beyond fields already fetched, except the approved
  `summary,description` read for TC ids (§2); moving or removing an existing page section beyond
  the move into Overview; changing fix-confirmation's behaviour beyond the stamp; changing a bot
  file beyond its `Evidence:` line.
- **Never:** estimate time or turnaround where a date or duration is missing; read message text
  from session logs (only `cost-state` numbers); store a ticket's summary or description (only
  the TC ids matched in it); edit a Jira ticket (the owner updates tickets).

## Out of scope (deferred)

- Rolling Jira keys up to a parent Feature or Epic (owner chose the Jira key).
- Splitting a shared session's cost across skills (owner chose function-level only).
- A feature key for the 426 legacy `TC12345_nn` ids: no map exists; they stay in "(no feature
  key)" (owner 2026-11-16).
- Codex active time; Cursor session cost.
- Cost of the Jira Bot / defect filing step.
- Running the dashboard server as a scheduled service.
- Stage 3 golden datasets.
- The By model view's function filter (§5) and the pipeline drill's "fix success" and "spend"
  columns (§6): later (owner 2026-11-17).

## Open questions

Resolved by the owner on 2026-11-16 (see Objective):
1. Defect → TC: link on the TC named in the ticket; list the tickets that name none (§2).
2. Legacy TC ids: no map; "(no feature key)".
3. Bots: they run on this Mac and write down evidence (§3).

Resolved by the owner on 2026-11-17 (§8): what applies the `ai-verify-*` labels (the Jira Bot
with strategy-test; the QA-Test Bot tests); the two unbuilt items are deferred.

Still open:
4. Does `grok usage` report `apiDurationMs`? On 2026-11-17 no live Grok usage receipt existed yet
   (no `usage/` folder in `~/Work/qa-runs`); the owner paused the schedule that day while fix PRs
   land. Check the first receipt on 2026-11-18.
