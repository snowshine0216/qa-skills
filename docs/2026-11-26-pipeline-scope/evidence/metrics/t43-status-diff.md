# T43: before/after status diff and final evidence (2026-11-27)

Sandbox: `t43-sandbox` in the session scratchpad, holding a copy of the primary ledger (taken after the T36 collect) plus copies of every
`metrics/` and `receipts/` file of qa-test-plan, qa-test-run, qa-wdio-author, qa-wdio-fix-jobs, defect-verify and automation-review
(210 records). Branch `claude/task-metrics-phase9` at `cbc0de609`.

## Collect (`--sources taskmetrics,usage`, no network)

- First: written 316, retired 81, rejected 0. The 81 are every live usage row (47 run-cost, 34 session-usage), retired once
  as the `usage` family. The 316 are run units relinked by T40 (`facts.records` replaces `facts.usage`).
- Second: written 0, retired 0, rejected 0.

## Status diff (`status --from 2026-11-12 --to 2026-11-27`)

Columns: **T0** = `t0-status-before.json` (2026-11-26, window to 11-26) · **before** = main `d41c3fce5` on the current ledger ·
**T40** = after T37–T40 · **T43** = after T41–T42 and the collect above.
Times are ms. "(partial)" marks a partial state.

| metric | T0 | before | T40 | T43 |
|---|---|---|---|---|
| cost.coverage:areview | 0.5515 | 0.5956 | 0.5956 | 0.5956 |
| cost.coverage:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| cost.coverage:areviewhand | 0.3448 | 0.3788 | 0.3788 | 0.3788 |
| cost.coverage:author | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| cost.coverage:fixareview | 0.0000 (partial) | 0.0000 (partial) | 0.0000 (partial) | 0.0000 (partial) |
| cost.coverage:fixdirect | 1.0000 (partial) | 1.0000 (partial) | 0.5556 (partial) | 0.5556 (partial) |
| cost.coverage:plan | 1.0000 (partial) | 1.0000 (partial) | 1.0000 (partial) | 1.0000 (partial) |
| cost.coverage:run | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| cost.coverage:verify | unavailable NO_TASK_METRICS | 0.8000 | 0.8000 | 0.8000 |
| cost.per-run:areview | 1.8375 (partial) | 1.7342 (partial) | 1.7342 (partial) | 1.7342 (partial) |
| cost.per-run:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| cost.per-run:areviewhand | 0.7608 (partial) | 2.2655 (partial) | 2.2655 (partial) | 2.2655 (partial) |
| cost.per-run:author | 43.7363 | 43.7363 | 43.7363 | 43.7363 |
| cost.per-run:fixareview | 0.0000 (partial) | 0.0000 (partial) | 0.0000 (partial) | 0.0000 (partial) |
| cost.per-run:fixdirect | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_ELIGIBLE_SESSIONS | 12.0541 (partial) | 12.0541 (partial) |
| cost.per-run:plan | 11.8964 (partial) | 11.8964 (partial) | 10.4304 (partial) | 10.4304 (partial) |
| cost.per-run:run | 123.4085 | 99.1259 | 123.4085 | 123.4085 |
| cost.per-run:verify | unavailable NO_TASK_METRICS | 10.5114 (partial) | 10.5114 (partial) | 10.5114 (partial) |
| cost.per-success:areview | 0.1670 (partial) | 0.2255 (partial) | 0.2255 (partial) | 0.2255 (partial) |
| cost.per-success:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| cost.per-success:areviewhand | 0.2254 (partial) | 0.8593 (partial) | 0.8593 (partial) | 0.8593 (partial) |
| cost.per-success:author | 65.6045 | 65.6045 | 43.7363 | 43.7363 |
| cost.per-success:fixareview | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS |
| cost.per-success:fixdirect | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS |
| cost.per-success:plan | 11.8964 (partial) | 11.8964 (partial) | 20.8608 (partial) | 20.8608 (partial) |
| cost.per-success:run | 12.7664 | 33.0420 | 14.2394 | 14.2394 |
| cost.per-success:verify | unavailable NO_TASK_METRICS | 1.9466 (partial) | 1.9466 (partial) | 1.9466 (partial) |
| cost.total:automation-fix | 84.3786 (partial) | 84.3786 (partial) | 84.3786 (partial) | 84.3786 (partial) |
| cost.total:automation-review | 20.7859 (partial) | 47.4658 (partial) | 47.4658 (partial) | 47.4658 (partial) |
| cost.total:defect-verify | — | 52.5570 (partial) | 52.5570 (partial) | 52.5570 (partial) |
| cost.total:formal-verification | unavailable NO_SESSIONS | unavailable NO_SESSIONS | unavailable NO_SESSIONS | unavailable NO_SKILL_KEYS |
| cost.total:new-feature-test | 536.8535 | 543.1560 | 543.1560 | 543.1560 |
| cost.total:rtt-verify | unavailable NO_TASK_METRICS | — | — | — |
| time.active-per-run:areview | 3376250.0000 | 6513307.6923 | 6513307.6923 | 6513307.6923 |
| time.active-per-run:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| time.active-per-run:areviewhand | 3339250.0000 | 8214545.4545 | 8214545.4545 | 8214545.4545 |
| time.active-per-run:author | 27586909.3333 | 27586909.3333 | 70523333.3333 | 70523333.3333 |
| time.active-per-run:fixareview | 2338000.0000 (partial) | 2338000.0000 (partial) | 2338000.0000 (partial) | 2338000.0000 (partial) |
| time.active-per-run:fixdirect | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_ELIGIBLE_SESSIONS | 29622000.0000 (partial) | 29622000.0000 (partial) |
| time.active-per-run:plan | 2425098.5000 (partial) | 2425098.5000 (partial) | 17556750.0000 (partial) | 17556750.0000 (partial) |
| time.active-per-run:run | 61821081.3333 | 43134969.0000 | 67652666.6667 | 67652666.6667 |
| time.active-per-run:verify | unavailable NO_TASK_METRICS | 476800.0000 | 476800.0000 | 476800.0000 |
| time.active-per-success:areview | 306931.8182 | 846730.0000 | 846730.0000 | 846730.0000 |
| time.active-per-success:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| time.active-per-success:areviewhand | 989407.4074 | 3115862.0690 | 3115862.0690 | 3115862.0690 |
| time.active-per-success:author | 41380364.0000 | 41380364.0000 | 70523333.3333 | 70523333.3333 |
| time.active-per-success:fixareview | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS |
| time.active-per-success:fixdirect | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_COVERED_SUCCESS | unavailable NO_COVERED_SUCCESS |
| time.active-per-success:plan | 2425098.5000 (partial) | 2425098.5000 (partial) | 35113500.0000 (partial) | 35113500.0000 (partial) |
| time.active-per-success:run | 6395284.2759 | 14378323.0000 | 7806076.9231 | 7806076.9231 |
| time.active-per-success:verify | unavailable NO_TASK_METRICS | 88296.2963 | 88296.2963 | 88296.2963 |
| time.active-total:automation-fix | 25671751.0000 (partial) | 25671751.0000 (partial) | 212030000.0000 | 212030000.0000 |
| time.active-total:automation-review | 27010000.0000 | 84673000.0000 | 84673000.0000 | 84673000.0000 |
| time.active-total:defect-verify | — | 2384000.0000 | 2384000.0000 | 2384000.0000 |
| time.active-total:formal-verification | unavailable NO_SESSIONS | unavailable NO_SESSIONS | unavailable NO_SESSIONS | unavailable NO_SKILL_KEYS |
| time.active-total:new-feature-test | 274555120.0000 | 276099847.0000 | 484755000.0000 | 484755000.0000 |
| time.active-total:rtt-verify | unavailable NO_TASK_METRICS | — | — | — |
| tokens.per-success:areview | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:areviewfile | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS | unavailable NO_TASK_METRICS |
| tokens.per-success:areviewhand | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:author | 143096373.0000 | 143096373.0000 | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:fixareview | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:fixdirect | unavailable NO_ELIGIBLE_SESSIONS | unavailable NO_ELIGIBLE_SESSIONS | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:plan | 23951737.0000 (partial) | 23951737.0000 (partial) | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:run | 45049009.0690 | 112276843.0000 | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |
| tokens.per-success:verify | unavailable NO_TASK_METRICS | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED | unavailable TOKENS_NOT_REPORTED |

T40 → T43: only `cost.total` / `time.active-total:formal-verification` change, in reason (NO_SESSIONS → NO_SKILL_KEYS; still no value).

## Against the acceptance

- **Cost: met.** Every `cost.total` equals T0, except new-feature-test +6.3024 (BCIN-10750, in the ledger since 2026-11-27), and the
  automation-review and defect-verify movements that come from new runs and the T36 backfill. Spend per skill: plan 41.7217,
  run 370.2254, author 131.2089, fix-jobs 84.3786, defect-verify 52.5570.
- **Per-success: changed by rule.** The record path divides by every success hit inside the filter, the rule verify and areview
  already used (plan 11.90 → 20.86, author 65.60 → 43.74, run 33.04 → 14.24; T0's run 12.77 had 29 successes, 26 today).
- **Time: not met (open, owner).** `time.active-*` for plan, run, author and fixdirect read `elapsed_seconds`. Backfilled attempts
  hold wall time (end − start), not the AI active time a session reported: new-feature-test 276.1 M → 484.8 M ms, automation-fix
  25.7 M → 212.0 M ms.
- **Tokens: lost (open).** `tokens.per-success` for plan, run and author is TOKENS_NOT_REPORTED: `taskCostMetrics` has no token
  measure. Records carry tokens per step (`steps[].tokens`), so a sum over steps could restore it.

## Playwright (desktop 1440×900, mobile 390×844, full page)

`output/playwright/t43/{overview,automation-review,automation-fix,defect-verify,new-feature-test,formal-verification}-{desktop,mobile}.png`
in the worktree (output/ is gitignored). Every tab rendered; 0 console errors or warnings. Records behind a number, Cost by step
(records), Runs with record paths, Cost by feature → round, and the Formal tab's plan runs all show data.

Stale UI copy seen (follow-up, after the owner decides time):
- Spend and AI time tiles say "k of n sessions reported", and AI time says "model + tool time, not waiting" although it is now
  record elapsed (wall) time.
- The per-skill table's USD/run cells end in "· 0 sessions".
- The page footer says "Cost and model come from agent session receipts (Stage 2)".
- Cost by step shows "(not recorded) … unknown" when one record in the row has unknown cost, while Spend sums the known costs and
  shows coverage (the T38 open question).

## After the owner's decisions (2026-11-27: AI time from steps, per-success rule accepted, tokens from steps, Cost by step known sums)

`status-decisions.json` on the same sandbox. All 32 `cost.*` results are identical to the table above.

| metric | T0 | T43 above | now |
|---|---|---|---|
| time.active-total:new-feature-test | 274,555,120 (16/16) | 484,755,000 | 3,025,000 partial, TIME_COVERAGE 2/11; wallMs 484,755,000 |
| time.active-total:automation-fix | 25,671,751 (partial) | 212,030,000 | unavailable TIME_NOT_REPORTED 0/11; wallMs 212,030,000 |
| time.active-total:automation-review | 27,010,000 | 84,673,000 | unavailable TIME_NOT_REPORTED 0/183; wallMs 84,673,000 |
| time.active-total:defect-verify | — | 2,384,000 | 1,168,000 partial 1/5; wallMs 2,384,000 |
| tokens.per-success:author | 143,096,373 | TOKENS_NOT_REPORTED | 95,397,582 (3/3) |
| tokens.per-success:run | 45,049,009 | TOKENS_NOT_REPORTED | 50,246,972 (3/3) |
| tokens.per-success:plan | 23,951,737 (partial) | TOKENS_NOT_REPORTED | 41,365,860 (4/4, source-partial) |
| tokens.per-success:verify | NO_TASK_METRICS | TOKENS_NOT_REPORTED | 5,072,154 (5/5) |

- Token totals equal T0 where the records are the same (author 286,192,746; run 1,306,421,263); per-success moves only by the
  accepted success rule.
- AI time is the step `ai_seconds` of records that a share pays in full. Only three records carry it today (plan rounds
  BCIN-6386-formal and BCIN-10750, defect-verify BCIN-10936); backfilled records hold one `(not recorded)` step, and automation-review
  records have no steps. AI time is "not reported" there by design (owner decision 1); the Wall time tile carries the elapsed figure.
- Playwright after the change: `output/playwright/t43-decisions/` (six tabs × desktop and mobile, plus Cost · time · model and Cost by
  step crops); 0 console errors.
- Minor, open: per-run cells read "· 0 successes" where no success divisor applies.

**T43 acceptance (as amended by the owner's decisions): met.** Cost equals T0 apart from BCIN-10750; time is AI time where recorded,
with wall time shown apart; tokens are restored from steps.
