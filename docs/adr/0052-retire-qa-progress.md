# Retire qa-progress; harness-scorecard measures the QA harness

## Status

Accepted — 2026-11-14 (owner approval in the harness-scorecard Stage 1 review). Supersedes
ADR-0039 through ADR-0049 for current behavior; those ADRs remain as history.

## Context

qa-progress (≈858 files, ≈45k lines) collected owner-centred evidence: confirmed PRs, AI
closes, RCA candidates, an AI Validation Metrics calendar, and a daily reporter feeding a
personal reporting bot. The new goal is different: a reliable **QA harness**, measured per
skill (success, precision, recall) from claim-level evidence that the bots and skills already
leave behind. Keeping both would mean two collectors and two dashboards with conflicting
definitions of the same labels.

## Decision

Delete `skills/qa-progress/` and everything that served only it:

- the skill, its references, scripts and tests;
- the `dashboard:review`, `dashboard:rebuild` and `dashboard:intake` npm scripts;
- `lib/qa-plans/run-reader/tests/dailyWindow.test.mjs`, which only exercised the qa-progress
  daily CLI (the run-reader's own window tests remain);
- the qa-progress compatibility assertions in `lib/time/tests/instant.test.mjs`;
- the remaining qa-progress recorder hand-off in **qa-wdio-fix-jobs**, which ADR-0044 had
  already ruled dead (its removal item T13-08 was never done): the `run.sh record` route, the
  SKILL.md "Recording" and "7. Owner review" sections, the `eval/` projection folder, the
  recorder-only tests, and the `QA_PROGRESS_APPROVED_REVIEWER` entry in `.env.example`. The
  scan, validate and 3/3 rerun gates are unchanged; only "record it as an event" wording went.

The last commit that still has the code is tagged `pre-qa-progress-retirement`.

Measurement moves to the new `harness-scorecard` skill (spec:
`docs/2026-11-14-claim-ledger/`). It reads Jira and GitHub itself and does not read any
qa-progress store, which keeps ADR-0048's separation in spirit.

## What moved instead of being deleted

| From | To | Why |
|---|---|---|
| `skills/qa-progress/scripts/lib/metrics/wilson.mjs` (+ test) | `lib/stats/wilson.mjs` | Wilson intervals (ADR-0049) are reused by harness-scorecard |
| `SAFETY_FLAGS` in the qa-progress recorder contract | `skills/qa-wdio-fix-jobs/scripts/lib/scan/flags.mjs` (since 2026-11-16: `lib/ai-qa/safetyFlags.mjs`, shared with harness-scorecard) | The diff scanner (`run.sh scan`) still needs them |
| The `grok usage` field mapping in the qa-wdio-fix-jobs SKILL.md | `docs/2026-11-14-claim-ledger/stage-2-notes-grok-usage.md` | Verified against 34 live sessions; Stage 2 (cost and model receipts) reuses it |

## Consequences

- The AVM-1146 dashboard redesign on the qa-progress dashboard is dropped.
- The personal reporting bot (ADR-0042) and the QA Progress Reporter's daily `collect` stop
  working; their data needs are covered by harness-scorecard.
- The label conventions still apply: `ai-discovered`, `ai-filed`, `ai-assisted`, `ai-escaped`.
  `ai-fix-confirmation` is renamed to `ai-verify-pass` / `ai-verify-block`; the old label is
  read as a legacy pass.
- `output/qa-progress/` data on any machine is left untouched (none exists in the primary
  checkout as of 2026-11-14).
- Restore if needed: `git checkout pre-qa-progress-retirement -- skills/qa-progress`.
