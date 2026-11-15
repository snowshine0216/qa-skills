# Implementation Plan: harness-scorecard Stage 1, Milestone 1

Status: **approved 2026-11-14**. Tasks stay in this file until Milestone 1 is done (owner decision).
Specs: [SPEC-ledger-core.md](../SPEC-ledger-core.md), [SPEC-grok-pipeline-reader.md](../SPEC-grok-pipeline-reader.md).
Definitions: [METRICS-CATALOG.md](../METRICS-CATALOG.md). Map: [CAPABILITY-MAP-stage-1.md](../CAPABILITY-MAP-stage-1.md).
Task tracking: the repo designates **GitHub Issues** (`docs/agents/issue-tracker.md`). After you
approve, each task below becomes one issue (label `ready-for-agent`), and this section becomes
the ordered index. Until then this file is the list.

## Progress (2026-11-14) — Milestone 1 DONE (Checkpoint D passed)

| Tasks | State | Commit |
|---|---|---|
| 1 Baseline + Wilson to lib/stats | done | `c1b6345c7` |
| 2 Retire qa-progress (incl. qa-wdio-fix-jobs recorder hand-off) | done — ADR-0052 approved by owner | `e9020adea` |
| 3–5 Skeleton, row contract, store | done | `53675bfd7`, `9c46ee39c` |
| 6–11 Metrics, states, corrections, invariants, trace | done | `593d0e02e` |
| 12–17 Grok reader (shapes, hand reports, fix progress, archives, readGrok) | done | `5d07d547c`, `ec205094f` |
| 18 Answer key | done — **signed by owner 2026-11-14**, rebuilt from the review pages | `3e89ffe60`, `603462cb2` |
| 19 Collector | done — real run 335 rows, re-run 0 new | `19f2dc3ef` |
| 20 Server + API | done | `42671f35e` |
| 21–23 Dashboard on real data, refresh, browser evidence | done | `8ad20c84c` |
| Review fixes A–E (code review + security audit) | done | `4aca784eb`, `6a071731b` |
| F Consolidated review pages; first-call scoring; revisions count as false calls | done | `603462cb2` |

Deviations recorded while building: genuineness rule order fixed (catalog §6); corrections live
only in `corrections.jsonl`; fix-funnel invariant became a consistency check; the job-count
invariant compares distinct failed jobs; per-run `*summary*.json` files are helpers; known-issue
hand verdicts set `facts.known`; risky changes with unknown approval are pending; pre-10-26
history contributes Jenkins day counts only (no Review Bot triage existed then).

## Overview

Milestone 1 ends with **real Grok-pipeline numbers on the local dashboard**:

1. retire qa-progress;
2. build `ledger-core` (rows, store, metric functions, states, corrections, invariants, trace);
3. build `grok-pipeline-reader` over all of `~/Work/qa-runs`, including archives;
4. a local-only collector;
5. the scorecard UI with the per-skill scorecard on top, served on loopback, with "Refresh now".

Milestone 2 (Jira and GitHub truths, skill-run reader, review queue, schedule, the two skill
follow-ups) is planned after the Milestone 1 review.

## Architecture decisions

- **One skill, `skills/harness-scorecard/`.** Shared pieces go to `lib/`: only `lib/stats/wilson.mjs`
  in Milestone 1.
- **Pure core, I/O at the edges:** `store.mjs`, the reader `index.mjs` files, `run.mjs` and the
  server are the only I/O modules. Metric code is pure and table-tested.
- **Metric functions for every Stage 1 catalog id are built now**, including defect, verify and
  skill metrics whose sources arrive in Milestone 2. Until then they return `error` (missing
  source), which is honest and keeps the catalog↔code parity test meaningful.
- **The UI reuses the prototype's render modules**, swapping the sample ledger for a JSON API.
  The theme, layout and breakdown are unchanged; the per-skill scorecard moves to the top.
- **Archive extraction uses the system `tar`**, with a validating listing pass first (reject
  absolute paths, `..`, symlinks and hard links; size cap), into
  `output/harness-scorecard/extracted/<sha256>/`.
- **Work happens on this worktree's branch** with local, explicit-path commits per task. No
  push or PR without asking.

## Task list

Sizes: S = 1–2 files, M = 3–5 files. Every task follows TDD (RED test first). The checkpoint
command is `npm test`, compared against the baseline from Task 1.

### Phase 0: Retire qa-progress

**Task 1: Baseline and move Wilson to `lib/`** (S)
- Record the current `npm test` red-file list as the baseline (known red files at HEAD are
  not this work's).
- Move `wilson.mjs` and its test to `lib/stats/`, and point the prototype at it.
- Acceptance:
  - [ ] the baseline is saved in `tasks/baseline.md`;
  - [ ] `npx vitest run lib/stats` passes;
  - [ ] the prototype still renders, with no console errors.
- Files: `lib/stats/wilson.mjs`, `lib/stats/tests/wilson.test.mjs`, `prototype/js/format.js`, `tasks/baseline.md`.
- Depends on: —

**Task 2: Retire qa-progress** (M, mostly deletion)
- Tag `pre-qa-progress-retirement` (local) and delete `skills/qa-progress/`.
- Remove the `dashboard:*` npm scripts.
- Fix the two `lib/` tests that import qa-progress: drop the qa-progress compatibility
  assertions in `lib/time/tests/instant.test.mjs`, and delete the qa-progress-fixture cases in
  `lib/qa-plans/run-reader/tests/dailyWindow.test.mjs` (keep any case that doesn't need them).
- Write ADR-0052 (retirement; supersedes ADRs 0039–0049 for current behavior; AVM-1146 and
  the reporting bot dropped) and a CHANGELOG entry.
- Acceptance:
  - [ ] `grep -r "skills/qa-progress"` finds only docs and ADR history;
  - [ ] `npm test` shows no red file that isn't in the baseline;
  - [ ] ADR-0052 exists.
- Files: `skills/qa-progress/**` (deleted), `package.json`, the 2 `lib` tests, `docs/adr/0052-*.md`, `CHANGELOG.md`.
- Depends on: 1

**Checkpoint A:** suite green against the baseline; you review the ADR.

### Phase 1: `ledger-core`

**Task 3: Skill skeleton and CLI boundary** (S)
- `SKILL.md` (with `command:`), `run.sh`, `run.mjs`: `--self-test` and `status` on an empty store.
- Acceptance:
  - [ ] subprocess smoke test: `--self-test` exits 0;
  - [ ] `status` prints valid `harness-scorecard/v1` JSON.
- Files: `SKILL.md`, `scripts/run.sh`, `scripts/run.mjs`, `scripts/test/cli.test.mjs`.
- Depends on: 2

**Task 4: Row contract** (S)
- `schema.mjs` (`LANES`, `validateRow`) and `rowId.mjs`.
- Acceptance:
  - [ ] valid rows pass;
  - [ ] each rule has a rejection test (missing date, bad lane, `''` instead of `null`, …);
  - [ ] ids are stable for equal natural keys.
- Files: `ledger/schema.mjs`, `ledger/rowId.mjs`, 2 tests.
- Depends on: 3

**Task 5: Store** (M)
- `store.mjs`: open, migrate, append revisions, receipts, seen keys, read latest. No in-place updates.
- Acceptance:
  - [ ] real-sqlite temp-dir tests for append → latest;
  - [ ] migration from an empty file;
  - [ ] an attempted update of an existing revision is refused.
- Files: `ledger/store.mjs`, `ledger/latest.mjs`, `ledger/seenKeys.mjs`, 3 tests.
- Depends on: 4

**Task 6: Result states and catalog registry** (M)
- `result.mjs` (state precedence) and `catalog.mjs` (ids, dims, required sources, stage).
- Add a **parity test**: catalog ids ↔ exported metric functions.
- Acceptance:
  - [ ] each state's precedence is tested;
  - [ ] the parity test fails on a missing or extra id.
- Files: `metrics/result.mjs`, `metrics/catalog.mjs`, 2 tests.
- Depends on: 4

**Task 7: Corrections** (M)
- Pure correction model; store table; `corrections add|export|import`; latest wins; `corrected` counts.
- Acceptance:
  - [ ] export → delete db → import gives identical metric output;
  - [ ] invalid corrections are rejected with a reason.
- Files: `ledger/corrections.mjs`, `store.mjs`, `run.mjs`, 2 tests.
- Depends on: 5, 6

**Task 8: Pipeline metrics** (M)
- `review.coverage`, `review.prod-precision`, `review.prod-recall-observed`, `misclassified`,
  `hand.conclusive`, `hand.product-precision`, `hand.product-recall-observed`, `fallback`.
- Acceptance:
  - [ ] one table-driven test per catalog row, covering population, hit, pending, 0/0 and unknown dimensions.
- Files: `metrics/pipeline.mjs`, test.
- Depends on: 6

**Task 9: Fix metrics** (S)
- `fix.success`, `fix.precision`, `fix.false-fix`, `fix.unauthorized`, plus the `fixdirect.*` variants.
- Acceptance:
  - [ ] table-driven tests, including the 14-day pending window and approved vs unapproved risky changes.
- Files: `metrics/fix.mjs`, test.
- Depends on: 6

**Task 10: Defect, verify and skill metrics with genuineness** (M)
- `genuineness.mjs` (catalog §6, rule precedence); `defect.precision`, `defect.count`;
  `verify.*`; `plan.*`; `run.detection`; `author.*`; `escape.rate`.
- Acceptance:
  - [ ] every §6 rule has a test, including the survey cases (verified + Will Not Fix →
    unconfirmed; Done with a merged PR → real; archived → not-real);
  - [ ] a defect with both labels is counted once.
- Files: `metrics/genuineness.mjs`, `metrics/defect.mjs`, `metrics/skills.mjs`, 3 tests.
- Depends on: 6

**Task 11: Filters, aggregation, invariants and trace** (M)
- Lift `filters.mjs` and `aggregate.mjs` from the prototype (with tests); add `invariants.mjs`,
  `trace.mjs`, and `status --metric <id> --trace` plus the filter flags.
- Acceptance:
  - [ ] each invariant has a failing-case test and sets `state: 'error'` with its name;
  - [ ] `--trace` lists exactly the rows behind k, n and pending.
- Files: `metrics/filters.mjs`, `metrics/aggregate.mjs`, `metrics/invariants.mjs`, `metrics/trace.mjs`, `run.mjs` (+ tests).
- Depends on: 7, 8, 9, 10

**Checkpoint B:** `npx vitest run skills/harness-scorecard` green; `status` on a hand-seeded
store shows every state correctly; you review the `status` JSON for one metric.

### Phase 2: `grok-pipeline-reader`

**Task 12: Normalizers** (S)
- `verdicts.mjs`, `tcIds.mjs`, `jiraKeys.mjs`, covering every raw verdict string in the
  2026-11-14 survey, TC expansion (`TC99187_04 / _05` → 2 ids), and key extraction that
  ignores `UTC-8` and `ISO-8601`.
- Acceptance:
  - [ ] 0 unknown verdicts across the current hand reports.
- Files: 3 modules + 3 tests.
- Depends on: 4

**Task 13a: Summary shapes, part 1** (M)
- `detectShape` plus parsers for the `classifications[]`, `scriptFailures/prodFailures`, and
  `overall + views` shapes, with sanitized real fixtures.
- Acceptance:
  - [ ] each fixture parses;
  - [ ] an unknown shape → `UNKNOWN_SUMMARY_SHAPE`.
- Files: `shapes/detectShape.mjs`, 3 parsers, tests + fixtures.
- Depends on: 12

**Task 13b: Summary shapes, part 2** (M)
- The remaining shapes: `class_counts/counts`, `failed_jobs/failures`, `items`, `per_view`,
  `parse_summary`, `handoff_summary`.
- Acceptance:
  - [ ] every summary JSON on disk (folders and archives) maps to a known shape or is quarantined with a reason.
- Files: 4–5 parsers, tests + fixtures.
- Depends on: 13a

**Task 14: Hand-report parser** (S)
- Summary table → verdict rows, with the fallback reason taken from the parenthesis.
- Acceptance:
  - [ ] all HAND-REPORT / REPORT / HAND-* fixtures parse;
  - [ ] the property test holds (every table row is either a row or quarantined).
- Files: `handReport.mjs`, test + fixtures.
- Depends on: 12

**Task 15: Fix progress** (M)
- OWNER / IMPLEMENT / PUSH summaries, QUEUE files and handoff pack matrices → fix step facts
  (`null` when unknown).
- Acceptance:
  - [ ] the 2026-10-30 handoff fixture yields the documented per-item steps (A1 2/3, A2 3/3, A3 0/3, …).
- Files: `fixProgress.mjs`, test + fixtures.
- Depends on: 12

**Task 16: Safe archive extraction** (M, security)
- Listing-pass validation, then `tar` extraction into `extracted/<sha256>/`; dedupe by file hash.
- Acceptance:
  - [ ] crafted archives with `../`, an absolute path, a symlink or a hard link are rejected,
    and nothing is written outside the target folder;
  - [ ] the size cap is enforced;
  - [ ] the real archives extract.
- Files: `readers/grok/archives.mjs`, test + crafted fixtures.
- Depends on: 3

**Task 17: `readGrok` orchestration** (M)
- Walk folders by content shape; resolve dates (file date, then folder-name patterns, else
  `UNDATED`); incremental hashes; receipts; quarantine; `read grok --dry-run`.
- Acceptance:
  - [ ] re-running on unchanged files emits 0 rows;
  - [ ] the receipt counts add up;
  - [ ] the dry run over the real `~/Work/qa-runs` finishes and lists any quarantine.
- Files: `readers/grok/index.mjs`, `dates.mjs`, `run.mjs`, tests.
- Depends on: 13b, 14, 15, 16

**Task 18: Answer key** (S + **your sign-off**)
- Copy and sanitize 2026-11-06 afternoon, 2026-11-10 afternoon and 2026-10-30 reporteditor.
- Generate a worksheet of the expected per-metric counts.
- **You verify it by hand and sign it.**
- Then add a reconciliation test pinning those numbers.
- Acceptance:
  - [ ] signed worksheet committed;
  - [ ] the reconciliation test passes.
- Files: `fixtures/answer-key/**`, `answer-key.md`, `answerKey.test.mjs`.
- Depends on: 11, 17

**Checkpoint C:** reader tests green; the real dry run has 0 unknown shapes and 0 unknown
verdicts (or each is listed with a reason you accept); the answer key is signed.

### Phase 3: Collector and dashboard (Milestone 1)

**Task 19: Local collector** (M)
- `collect` runs `readGrok` and writes rows, receipts and seen keys to the store; per-summary
  invariant warnings; single-flight lock (`lib/processMutex.mjs`).
- Acceptance:
  - [ ] `collect` then `status` shows real pipeline numbers;
  - [ ] a second `collect` adds 0 rows;
  - [ ] a concurrent second `collect` is refused cleanly.
- Files: `collector/collect.mjs`, `run.mjs`, tests.
- Depends on: 11, 17

**Task 20: Scorecard server and JSON API** (M)
- Loopback-only HTTP: `GET /api/results`, `/api/breakdown`, `/api/rows`, `/api/coverage`, and
  static assets; filter parameters match the prototype URL state.
- Acceptance:
  - [ ] server tests on an ephemeral port;
  - [ ] it refuses non-loopback binds;
  - [ ] API output equals `status` output for the same filters.
- Files: `ui/server.mjs`, `ui/api.mjs`, tests.
- Depends on: 19

**Task 21: Dashboard on real data** (M)
- Move the prototype UI into `skills/harness-scorecard/ui/`; replace the sample ledger with API
  calls; put the **per-skill scorecard on top** (success / precision / recall, with state
  badges: partial, error, unavailable, Stage 3); keep breakdown, pipeline, fix and drill-down;
  the coverage table comes from receipts.
- Acceptance:
  - [ ] every state renders distinctly and never as 0%;
  - [ ] the breakdown "Filter to this" works on real data;
  - [ ] no console errors.
- Files: `ui/assets/**` (moved), `ui/assets/js/api.js`, `render/skills.js`.
- Depends on: 20

**Task 22: Refresh now** (S)
- `POST /api/refresh` runs the collector (locked); the bar shows "data as of" and per-source
  status from receipts.
- Acceptance:
  - [ ] refresh updates the "as of" time;
  - [ ] a refresh during a running collect shows "already running";
  - [ ] a source failure shows on the affected tiles.
- Files: `ui/api.mjs`, `ui/assets/js/main.js`, tests.
- Depends on: 21

**Task 23: Browser verification** (S)
- Playwright desktop (1440) and mobile (390) on the real store: theme, filters, breakdown,
  drill-down, refresh. Evidence goes in `output/playwright/harness-scorecard/`.
- Acceptance:
  - [ ] screenshots saved;
  - [ ] the flows work;
  - [ ] no console errors.
- Depends on: 22

**Checkpoint D (Milestone 1 review):** real Grok numbers on the dashboard; `npm test` green
against the baseline; you review the numbers against the signed answer key. Then the
Milestone 2 plan.

## Parallelization

After Task 6, Tasks 8, 9 and 10 can run in parallel. After Task 4, Tasks 12–16 can run in
parallel with Phase 1. If agents are used, each gets its own checkout (no shared worktree, no
`git stash`), and the coordinator integrates the commits in order.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| The summary JSON shapes are more varied than the 14 surveyed (archives add older days) | Med | Shape-by-signature with quarantine; Task 13b's acceptance covers every file on disk; unknown shapes show as `partial`, never as guesses |
| Hidden consumers of qa-progress | Med | Baseline + grep in Task 2; the tag allows a one-command restore |
| Archive contents are large or unexpected | Med | Validating listing pass, size cap, per-archive receipts |
| The answer key needs your time | Med | A worksheet keeps the hand check to about 30 minutes; the reconciliation test waits on your sign-off, other tasks don't |
| `node:sqlite` is experimental | Low | Already used in this repo through `lib/nodeSqlite.mjs` on the pinned Node versions |
| Defect, verify and skill metrics show `error` until Milestone 2 | Low (expected) | The UI labels them "source arrives in Milestone 2" |

## Open questions

1. Create the 24 tasks (1–23, with 13 split into a and b) as **GitHub issues** now (the repo's tracker convention), or keep them in
   this file until Milestone 1 is done?
