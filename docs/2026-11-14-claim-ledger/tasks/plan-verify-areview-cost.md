# Plan: RTT verify and Automation review cost per step (SPEC-verify-areview-cost.md)

Branch `harness-scorecard-verify-areview-cost` (from `main` d979f44f3). One approval of the spec's §6
decisions covers every task below. TDD per task (RED → GREEN → refactor → commit). Gate after each task:
`npx vitest run skills/harness-scorecard skills/defect-verify skills/automation-review lib/run-trace lib/run-receipt lib/tests/noBridgeSelector.test.mjs`.
Subagent prompts forbid `git stash` and spawning agents.

## Phase 1: RTT verify

### T0 Shared usage and step rollup in lib/ (no behavior change)
- Move `usageLines.mjs`, `rollup.mjs`, `traceSteps.mjs` and the transcript/subagent locator of
  `sessionLogs.mjs` from `skills/defect-verify/scripts/lib/cost/` to `lib/run-trace/usage/`; add
  subagent `meta.json` agentType to what the locator returns. defect-verify re-imports.
- Tests move to `lib/run-trace/usage/tests/`; defect-verify tests unchanged and green.
- Accept: identical `cost_report.json` for a fixture run before and after.

### T1 verify-run rows (depends on T0)
- `readers/skills/verifyRuns.mjs` (pure) + I/O: `cost_report.json` → steps; else `trace.jsonl` → rollup at
  collect; else `STEPS_NOT_RECORDED`. Row `verify-run:<KEY>:<run>` with session id, steps, totals, source.
- Accept: fixtures for the three cases; a 7-defect shared session gives 7 rows whose step sums plus
  "rest of session" equal the session total (spec rule 3).

### T2 RTT verify tab: Cost by step + per-run panel (depends on T1)
- API field on `/api/functions` for rtt-verify: `steps[]` (step, runs, tokens, usd, aiMs, gateMs, source)
  and per-run rows; UI table in `render/fnCost.js` style and a run evidence panel.
- Accept: jsdom test; Playwright desktop + 390 px on a scratch copy, 0 console errors.

**Checkpoint A:** scratch real check: Spend $35.75 / 3 sessions, 15 runs "steps not recorded"; a fixture run
with a trace shows steps. Owner looks at the tab.

## Phase 2: Automation review

### T3 Move Grok-shared helpers out of readers/grok (no behavior change)
- `readers/grok/files.mjs` → `readers/shared/files.mjs`; `verdicts.mjs` normalizer → `readers/areview/verdicts.mjs`;
  `familyOfRef` → `metrics/dims.mjs`. Update imports (usage, areview, Jira readers, `ui/areviewEvidence.mjs`, cli).
- Accept: gate green, `grep -r "readers/grok" ` only inside `readers/grok/`.

### T4 Remove the Grok source and Grok-only metrics (depends on T3; D3, D6)
- Drop `grok` from `collector/sources.mjs` / `collect.mjs`, `readers/grok/**`, `readers/usage/grok*.mjs`,
  `settle/fixJoin.mjs`, Grok units in `settle/usage.mjs`, `ledger/origin.mjs` grok default, Grok metrics in
  `catalog.mjs` / `functions.mjs` / `turnaround.mjs`, cost keys `fix` `review` `hand` `fixdirect` from the tab.
- Counts row: automation PRs from `handoff/fix/*.result.json` draft PRs and `fix-opened` outcomes.
- Accept: tests rewritten or removed with the code they cover; a Grok-era `ai-filed` defect still counts in
  `defect.count`; the forbidden-machinery gate green.

### T5 Remove schedules (D4)
- Delete Schedule panel, controller, CSS, `/api/schedule`, `scheduleRoute/Cli/Api.mjs`, `areview.on-schedule`,
  `scheduleRows.mjs` rows (keep the schedule-log parse needed by T7).
- Accept: no `/api/schedule` (404), no panel in the DOM, metric gone from the catalog and tab.

### T6 automation-review stamps for file and fix (D5)
- `file` stamps `automation-review-file` in the run folder; `prepare-fix` start / `finish-fix` and
  `settle-fix` end stamp `automation-review-fix` in `handoff/fix/<slug>/receipts/`. Never fails the verb.
- Accept: automation-review tests for both verbs; SKILL.md line (skill-budget test green).

### T7 Scheduled session cost (logs/sessions)
- `readers/areview/sessionLogs.mjs`: `<profile>-<ts>-<letter>.json` × `schedule-log.jsonl` → session-usage
  rows (`reported`, stage = letter, runId, AI time = `duration_api_ms`); dedupe with a transcript-read row
  of the same session id.
- Accept: the five 2026-11-19 files map to their runs and stages; totals equal `total_cost_usd`.

### T8 Interactive sessions: windowed, priced attribution (depends on T0, T6; D1)
- For sessions stamped by `defect-verify` or `automation-review*`: split usage lines by run stamp windows,
  trace stage windows and subagent agentType (spec rule 2); USD `reported` when the session is wholly one
  step, else `priced`; a session with no `cost-state` is priced instead of NO_USAGE.
- Accept: fixture with two runs in one session and a judge subagent; reconciliation holds; other functions'
  sessions unchanged (NFT spend identical before and after on the scratch copy).

### T9 Automation review tab: Cost by stage + per-run panel (depends on T7, T8)
- Cost keys `areview`, `areviewhand`, `areviewfile`, `areviewfix`; table analyze (split by trace stage) ·
  hand · file · fix; per-run panel; spend reconciles to sessions.
- Accept: jsdom test; Playwright desktop + 390 px.

### T10 Docs
- METRICS-CATALOG, answer-key amendment (owner signs), defect-verify / automation-review SKILL.md lines,
  HANDOFF.

**Checkpoint B:** scratch real check (spec §7), code-reviewer + test-engineer + security-auditor in parallel,
fix every High/Medium, gate and pre-push suites green, PR.
