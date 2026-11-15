# Implementation Plan: harness-scorecard Stage 1, Milestone 2

Status: **approved 2026-11-14** ("approve for the rest of Milestone 2"), with the owner decisions
recorded in [SPEC-skill-run-reader.md](../SPEC-skill-run-reader.md) and
[SPEC-jira-github-reader.md](../SPEC-jira-github-reader.md). Milestone 1: [plan.md](plan.md) (done).

## Progress (2026-11-14) — all tasks built, at Checkpoint D

| Task | State | Commits |
|---|---|---|
| 1 Catalog (`defect.discovery-coverage`), settle | done | `1303f344f`, `5620dd30a` |
| 2 fix-jobs reader (agent) | done — 94 rows real | `dd24af8b8` |
| 3 plan / run / author readers (agent) | done — 11 plans, 14 runs, 7 author rows | `4d04f3ed9`, `bc408e8bb` |
| 4 Jira reader (agent) | done — 44 AI issues, 105 owned features, GET only | cherry-pick of `5c29d64cd` |
| 5 GitHub reader (agent) | done — 44 PRs, read only | `03ef6febf`, `b9cc316a7` |
| 6 Collector + settle integration | done — re-collect writes 0; incremental GitHub 24 calls | `0cbb2a1b6`, `660958d2c`, `1e2cde136`, `6ffb63842` |
| 7 Needs your input queue | done — 49 real questions | `2f01185c0`, `fc1cba414` |
| 8 Schedule | done — installed (09:00, 15:00) | `b11cd9ef6` |
| 9 qa-test-plan frozen draft (agent) | done | cherry-pick of `50c4ef0d0` |
| 10 fix-jobs ai-qa/v1 block (agent) | done; one parser shared with the scorecard | cherry-pick of `04204e3f9`, `660958d2c` |
| 11 OWNER_SUMMARY shapes; health panel grouping | done — NO_TC_ID 19 → 10 | `71b65204f`, `9104c608e` |

Open issues found on real data (for the owner):
1. **Waits, timeouts, retries — resolved 2026-11-15.** Owner: they need approval too. The catalog
   already counts them as risky (fix.unauthorized); qa-wdio-fix-jobs SKILL.md now makes every
   scan-flagged change (sleep/long wait, timeout, retry, skipped test, edit outside `tests/`) need its
   own approval and `assertion_changes` entry, and the plan template has a Risky changes table. Most of
   the 42 risky-approval questions are these flags.
2. **Merged fixes that fail again — resolved 2026-11-15.** All 38 `refailed` outcomes are the TC
   failing in a daily review within 14 days after merge (none from reverts or repeat fixes). Owner
   confirmed the daily runs use the branch the fixes land on, so the false-fix rates stand.
3. `author.first-ci-green` reads the checks on a PR's final commit, so it overstates "first time".
4. Keys only mentioned in `~/Work/qa-runs` are not used for archived detection (the presence rules
   track only keys once listed by the AI-label search).
5. The schedule runs `run.sh` from this worktree; reinstall from the primary checkout after merge.
6. `product_code_touched` = any path outside `tests/` (one hit: an `AGENTS.md` edit).

## Follow-up 2026-11-15 (owner "go")

| Change | Commit | Real-data effect |
|---|---|---|
| Readers: section-style hand reports, class-only tables, free-form fix summaries; handled notes don't mark partial | `c7b63cd50` | quarantined files 23 → 6; hand verdicts 52 → 63 |
| Prod call settled by later evidence (bounce, real defect ≤ 30 days, script fix green) | `ded4cd488` | review.prod-precision 8/35 (127 pending) → 8/44 (113 pending) |
| No PR + no activity 14 days = abandoned | `ded4cd488` | fix.success 7/26 (14 pending) → 7/38 (3 pending); fixdirect 19/45 (24) → 19/61 (5) |
| Discovery coverage: Duplicates out (no AI label = human-filed; the "Did AI find this?" question was dropped, owner) | `ded4cd488` + follow-up | 13/50 → 13/47 |
| English-only page (translate=no, text date fields, plain tooltip) | `ded4cd488` | 0 CJK characters with a zh-CN browser locale |

Still partial, on purpose: 3 bare FAIL hand lines (no product/script class), 2 folderlevelsharing
summaries that never name the TC base (`_3.._7`), 1 handoff line with abbreviated ids
(`6468_03`), 2 Grok job-count mismatches, 1 conflicting duplicate TC, 1 broken fix-jobs JSON.
The 113 unsettled possible-prod calls need the Grok Test Bot to hand-check every possible-prod call.
Evidence: `output/playwright/harness-scorecard/m3-{scorecard,queue}-{desktop,mobile}.png`.

## Follow-up 2026-11-15 (2): settle and prevent unchecked possible-prod calls

- `review.unchecked-prod` guardrail: possible-prod calls 2+ days old still unsettled. Real data:
  113 / 157 (72%).
- Needs your input: "Was this possible-prod failure a product issue?", one question per TC for
  calls unsettled 7+ days, grouped by latest call day with a bulk answer per day. Real data:
  76 questions covering 104 calls (40 TCs on the 10-15 day); 9 newer calls wait for the 7 days.
- Mobile: `.table-scroll` is positioned, so the Breakdown table's hidden label no longer widens
  the page (was 534 px at a 390 px viewport).
Evidence: `output/playwright/harness-scorecard/m4-{guardrails,queue,queue-1015}-{desktop,mobile}.png`.

## Overview

Milestone 2 ends with **every Stage 1 metric on real data** (none left at `SOURCE_NOT_COLLECTED`),
a **Needs your input** review queue, a twice-daily refresh, and the two approved skill follow-ups.

## Architecture decisions

- **Readers are pure-core modules with one I/O edge each** and never touch the collector, CLI or
  catalog. Each exports `readX(options) → { rows, quarantine, receipts, notes }`.
- **Settle runs in memory before the write.** The collector runs every reader, then
  `settle(rows, { asOf })` joins them (fix-jobs ↔ Grok fix episodes, PR facts → fix / author rows,
  Jira → pipeline / run rows, outcomes). Only settled rows reach the store, so a reader's raw row
  can never be counted by mistake. (Refines the spec's "new revision" wording.)
- **Retirement per source family** (`retireMissing`) extends to the new sources: `fixjobs-`,
  `qa-test-`, `author-`, `jira-`, `github-`; a failed or partial read never retires anything.
- **Parallel build:** Tasks 2–5 run as separate agents, each in its own git worktree, owning only
  its own new folders. The coordinator integrates their commits in order (Task 6) and owns every
  shared file (`collector/`, `cli/`, `run.mjs`, `metrics/catalog.mjs`, UI).

## Task list

### Phase A: foundation (coordinator)

**Task 1: Catalog, discovery coverage and settle** (M)
- Add `defect.discovery-coverage` (catalog entry, metric, UI label, parity test).
- `collector/settle.mjs` (pure): fix-jobs ↔ Grok episode join (explicit signal or same TC within
  14 days), fix `outcome` (green / refailed incl. **repeat fix within 14 days** / pending-window /
  abandoned / open), author `merged` / `firstCiGreen`, run `expected-defect` rows, defect `workflow`.
- Acceptance: table tests for every outcome and join; no fix counted in both `fix.*` and `fixdirect.*`.

### Phase B: readers (parallel agents, one worktree each)

**Task 2: skill-run-reader — qa-wdio-fix-jobs** (M) — `lib/readers/skills/{fixJobs,episodes}.mjs`
- Cutoff 2026-10-01 inclusive; tasks from `events/*.json` + `work/fix_plan.json` + `safety-scan.json`;
  explicit Fix Bot signal flag; PR (`repo#n`) from `pr-link`; risky flags with approval state.
- Acceptance: dry run over the real `output/qa-wdio-fix-jobs` with every unreadable file quarantined.

**Task 3: skill-run-reader — qa-test-plan, qa-test-run, qa-wdio-author** (M) — `lib/readers/skills/{testPlan,testRun,author}.mjs`
- Reuse `lib/qa-plans/run-reader` and `readRun.mjs`. Plan status per plan; scenario rows only with a
  frozen draft. Author cutoff 2026-10-01, three repos.
- Acceptance: dry run reads all 12 plans, 25 runs, author runs ≥ 10-01.

**Task 4: jira-github-reader — Jira** (M) — `scripts/jira-read.sh`, `lib/readers/jira/`
- GET-only via `jira-rest.sh`; AI-label search ≥ 10-01 with paging; changelog (reopen); verify rows;
  QA-Owner features + their defects (AI and non-AI) for discovery coverage and verify eligibility;
  archived detection by key; field discovery by name; escape rows.
- Acceptance: tests on recorded sanitized fixtures with a fake `jira-read.sh`; real dry run finds the
  44 AI-labelled issues.

**Task 5: jira-github-reader — GitHub** (M) — `lib/readers/github/`
- `gh` read commands only; PRs of `xuyin_mstr` in `web-dossier` ≥ 10-01 plus authoring repos;
  merged / closed / reverted / first CI / files; risky scan with `SAFETY_FLAGS`; merged-PR-by-key search.
- Acceptance: tests with a fake `gh` on PATH; real dry run finds the 44 web-dossier PRs.

### Checkpoint B
- [ ] Each reader's tests green in its worktree; real dry-run counts recorded below.

### Phase C: integration (coordinator)

**Task 6: Collector runs every reader + settle; dashboard on full data** (M)
- Integrate Tasks 2–5; `read <source> --dry-run` for each; `collect [--full]`; receipts per source.
- Acceptance: nothing shows `SOURCE_NOT_COLLECTED`; re-collect writes 0; desktop + mobile evidence.

### Phase D: owner features and follow-ups

**Task 7: Needs your input review queue** (M) — UI section + `POST /api/corrections` (same guard as refresh)
- Items: unconfirmed / conflicting defects, PRs not joined to a TC, risky changes without approval,
  unclear plan matches, any row override. Answers append to `corrections.jsonl`.
- Acceptance: answer → correction stored → metric recomputed and marked corrected; browser evidence.

**Task 8: Twice-daily schedule** (S) — `run.sh schedule install|uninstall|status` (launchd, 09:00 and 15:00 Asia/Shanghai)
- Acceptance: install writes one LaunchAgent plist; status shows next runs; uninstall removes it.

**Task 9: qa-test-plan freezes the raw AI draft** (S) — writes `draft.frozen.md` + sha256 before review
- Acceptance: qa-test-plan tests; the reader produces scenario rows from a new frozen draft.

**Task 10: qa-wdio-fix-jobs writes the `ai-qa/v1` block into the PR body** (S)
- TCs fixed, approved assertion changes; format from the retired qa-progress parser.
- Acceptance: fix-jobs tests; the GitHub reader parses the block.

**Task 11: Small reader fixes** (S) — OWNER_SUMMARY plan-only shape (`### TC… —` headings,
`failedTcs`); health panel folds per-view Jenkins rows into their family.

### Checkpoint D (Milestone 2 review)
- [ ] Full suite against the baseline; real numbers for every Stage 1 metric; review queue works;
  schedule installed; you review the numbers.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Jira / GitHub calls slow or rate-limited | Med | Incremental reads, cache per key, timeouts, `partial` receipts |
| Archived-issue behavior unconfirmed | Med | By-key fetch decides; first real run records what was observed |
| QA Owner set on few features | Med | Discovery / verify coverage show k/n and their population; empty → `unavailable` |
| Parallel agents conflict | Low | Disjoint folders; coordinator owns shared files; integration in order |
