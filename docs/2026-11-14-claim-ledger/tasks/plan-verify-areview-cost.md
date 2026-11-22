# Plan: RTT verify, Automation review and Automation fix cost per step (SPEC-verify-areview-cost.md)

Branch `harness-scorecard-verify-areview-cost` (from `main` d979f44f3). One approval of the spec covers
every task. TDD per task (RED → GREEN → refactor → commit). Gate after each task:
`npx vitest run skills/harness-scorecard skills/defect-verify skills/automation-review skills/qa-wdio-fix-jobs lib/run-trace lib/run-receipt lib/tests/noBridgeSelector.test.mjs`.
Subagent prompts forbid `git stash` and spawning agents.

## Phase 1: RTT verify

### T0 Shared usage and step rollup in lib/ (no behavior change)
- Move `usageLines.mjs`, `rollup.mjs`, `traceSteps.mjs` and the transcript/subagent locator of
  `sessionLogs.mjs` from `skills/defect-verify/scripts/lib/cost/` to `lib/run-trace/usage/`; the locator also
  returns each subagent's `meta.json` agentType. defect-verify re-imports.
- Accept: identical `cost_report.json` for a fixture run before and after; tests in `lib/run-trace/usage/tests/`.

### T1 verify-run rows (T0)
- `readers/skills/verifyRuns.mjs`: `cost_report.json` → steps; else `trace.jsonl` → rollup at collect; else
  `STEPS_NOT_RECORDED`. Row `verify-run:<KEY>:<run>`.
- Accept: three fixture cases; a 7-defect session: Σ run steps + rest of session = session total.

### T2 RTT verify tab: Cost by step + per-run panel (T1)
- Accept: jsdom test; Playwright desktop + 390 px on a scratch copy, 0 console errors.

**Checkpoint A:** scratch real check (Spend $35.75 / 3 sessions; 15 runs "steps not recorded"; fixture run
with steps). Owner looks at the tab.

## Phase 2: Automation review (review metrics only)

### T3 Move Grok-shared helpers out of readers/grok (no behavior change)
- `files.mjs` → `readers/shared/`; verdict normalizer → `readers/areview/verdicts.mjs`; `familyOfRef` →
  `metrics/dims.mjs`. Accept: `grep -r readers/grok` hits only `readers/grok/`.

### T4 Adapt the Grok review metrics (T3)
- `areview.fallback`, `turnaround.hand-verdict:areview` (RED first, fixtures from real run folders).
- Settle evidence: fix bounce and "script fix green 14 days" from both fix origins; drop the page-revision
  step; `grok-*` optional sources replaced by `qa-wdio-fix-jobs` / `areview-fix`.
- Accept: each adapted metric has a test per evidence step; k / n of the existing `areview.*` metrics
  unchanged on the scratch copy except where the new evidence settles a unit (listed).

### T5 Remove the Grok source and the Grok-only metrics (T4)
- Drop `grok` from sources/collect, `readers/grok/**`, `readers/usage/grok*.mjs`, `settle/fixJoin.mjs` (fix rows
  become origin `direct`), Grok units in `settle/usage.mjs`, `ledger/origin.mjs` default, `review.*` `hand.*`
  `fallback` `misclassified` `turnaround.hand-verdict` `turnaround.fix-merge:fix`, cost keys `fix` `review`
  `hand`. Automation review tab = review metrics + defect metrics; titles without the prefix.
- Accept: tests removed with the code they cover; a Grok-era `ai-filed` defect still counts; gate green.

### T6 Remove schedules (D4)
- Panel, controller, CSS, `/api/schedule`, `scheduleRoute/Cli/Api.mjs`, `areview.on-schedule`; keep the
  schedule-log parse for T8. Accept: `/api/schedule` 404, no panel in the DOM.

### T7 automation-review stamps: file, fix (D5)
- `file` stamps `automation-review-file`; `prepare-fix` start and `finish-fix` / `settle-fix` end stamp
  `automation-review-fix` in `handoff/fix/<slug>/receipts/`. Accept: automation-review tests; SKILL.md line.

### T8 Scheduled session cost (logs/sessions)
- `readers/areview/sessionLogs.mjs`: session JSON × `schedule-log.jsonl` → session-usage rows (`reported`,
  stage letter, runId); dedupe with a transcript row of the same session id.
- Accept: the five 2026-11-19 files map to their runs and stages; totals equal `total_cost_usd`.

### T9 Windowed, priced attribution for interactive sessions (T0, T7; D1)
- Sessions stamped by `defect-verify`, `automation-review*` or `qa-wdio-fix-jobs`: split by run stamp windows,
  trace stage windows and subagent agentType; `reported` when wholly one step, else `priced`; no
  `cost-state` → priced instead of NO_USAGE.
- Accept: fixture with two runs and a judge subagent in one session; reconciliation; New feature test
  spend identical before and after on the scratch copy.

### T10 Automation review tab: Cost by stage + per-run panel (T8, T9)
- Analyze (by trace stage) · hand · file. Accept: jsdom; Playwright desktop + 390 px.

## Phase 3: Automation fix tab

### T11 qa-wdio-fix-jobs capture in both modes
- `--case` mode resolves `handoff/fix/<slug>/` as the run folder; stamp `worktree` and `scan`; `stamp.sh`
  appends `trace.jsonl` step records; direct `publish` writes `publish.json` with the PR URL.
- Accept: bash tests (`tests/`) and vitest for the resolver; never fails a verb, stdout unchanged.

### T12 Fix rows from automation-review (`readers/areview/fixes.mjs`)
- `handoff/fix/<slug>/work/*.json` + `result.json` + `fix-opened` → `fix` rows origin `areview` (PR, steps,
  risky changes, ending). Accept: fixtures for draft-pr, failed, proposal-only; the two real 2026-11-21 fixes.

### T13 `automation-fix` function and metrics (T5, T12; D7, D8)
- `fix.*` over both origins with an origin breakdown, `turnaround.fix-merge`, counts row, cost keys
  `fixareview` / `fixdirect`; step costs from T9 windows (agent work = fix window minus verb steps).
- `proposal-only` episodes: out of `fix.success`, a Needs your input reason card (free text, `corrections.jsonl`), the reason on the episode (D7).
- Accept: direct-only k / n equal today's `fixdirect.*`; card saved and shown; tab jsdom; Playwright desktop + 390 px.

### T14 Docs
- METRICS-CATALOG, answer-key amendment (owner signs), SKILL.md lines (defect-verify, automation-review,
  qa-wdio-fix-jobs), HANDOFF.

**Checkpoint B:** scratch real check (spec §7), code-reviewer + test-engineer + security-auditor in parallel,
fix every High/Medium, gate and pre-push suites green, PR.
