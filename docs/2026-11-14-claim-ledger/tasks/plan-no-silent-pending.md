# Plan: no silent pending (SPEC-no-silent-pending.md)

Approved 2026-11-20. One plan approval covers all tasks. TDD per task: RED → GREEN → refactor → commit.

## Filing bullet grammar (shared by T1 and T4)

In a reader issue's header bullets, after `- Audit:`, exactly one of:
- `- Jira: [KEY](https://strategyagile.atlassian.net/browse/KEY)` (filed by this run, or a recurrence of KEY)
- `- Filing: not filed: false alarm (<why>)`
- `- Filing: not filed: by design (<source>)`
- `- Filing: owner decides (<what is missing>)`
- `- Filing: open (<next step>)` (only while the run state is running)

Parsed as `filing = { state: 'false-alarm' | 'by-design' | 'owner-decides' | 'open' | null, text }`
(case-insensitive on the leading words; anything else → state null, which validate-run reports).

## Tasks

| # | Task | Files | Acceptance | Verify |
|---|---|---|---|---|
| T1 | validate-run filing checks | lib/qa-plans/results/issueReport.mjs, runChecks.mjs | `filing-format` for an unknown Filing value; `filing-both` for Jira + Filing; `filing-missing` for a product issue with neither when the run is finished or paused; `filing-open` for open when finished or paused; running runs only get format checks | lib/qa-plans tests |
| T2 | qa-test-run docs | skills/qa-test-run/references/finding-template.md, execution-rules.md, results-template.md | the grammar above; Jira bullet also for a recurrence; settle suspected issues before finishing (fresh try → confirmed, or drop with reason) and `owner decides` is what is left | skillBudget and doc tests |
| T3 | qa-test-plan closing statuses | lib/qa-plans/parsePlan.mjs, skills/qa-test-plan/SKILL.md (or references) | `superseded` (with `Superseded by: <folder>`) and `abandoned` accepted; isPlanApproved false for both; SKILL says when to set them | lib/qa-plans + qa-test-plan tests |
| T4 | scorecard reader: Filing bullet | readers/skills/runIssues.mjs, testRun.mjs | `facts.filing` on issue rows; `false alarm`/`by design` → verdict false-alarm (verdictRaw kept) | readers tests |
| T5 | settle: recurrence key | collector/settle/recurrence.mjs (new), settle/index.mjs | a key-less finding with the same normalised title as a keyed finding of an earlier run of the same feature gets that key, `jiraKeySource: 'earlier-run'`, `recurrenceOf` | settle tests |
| T6 | plan rates: closed, superseded, experiment | metrics/skills.mjs (+ plan reasons), readers/skills/testPlan.mjs (scenario facts carry planStatus, folder) | draft cases and plan.approved units of a non-feature folder, an abandoned/superseded plan, or an unapproved plan whose key has an approved plan dated on or after it → left out with a reason | metrics tests |
| T7 | run precision: routed pending | metrics/runDetection.mjs, queue/findingItems.mjs, queue/matchItems.mjs | owner-decides → card when the run is finished or paused (no wait); suspected/intermittent with no key → "The run did not file this issue. Is it real?" card after 7 days (not a match card); pending reasons name the date or the event | metrics + queue tests |
| T8 | stuck units | metrics/stuck.mjs (new), ui/api.mjs coverage route, ui render (drilldown coverage note) | pending New feature test units whose route is a card dated on or before asOf with no queue item, or with no known route, are listed; shown as a note on the page | unit + api tests, Playwright |
| T9 | real check | scratch copy collect + serve | §5 numbers; 0 stuck; validate-run flags BCIN-6386 run 0952; desktop + 390 px screenshots | output/playwright/harness-scorecard/nsp-*.png |
| T10 | review + handoff | — | code-reviewer, test-engineer; HANDOFF updated | gate green |

Dependencies: T1→T2; T4→T7; T5, T6 independent; T7→T8→T9→T10. T1–T3 run as one delegated slice
(lib/qa-plans and skill docs) in parallel with T4–T8 (harness-scorecard only).

Gate: `npx vitest run skills/harness-scorecard skills/qa-test-plan skills/qa-test-run skills/qa-wdio-author lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans`.
