# SPEC: Automation review metric fixes (owner asks, 2026-11-23)

Status: owner asks 1-5 below are taken as the decision (owner message 2026-11-23). Answer-key
amendment at the end of `answer-key.md` for sign-off.

## Asks and decisions

1. **Failed TCs triaged (`areview.coverage`)**: MultiJob parent rows (`<job>#job`, decided NOT ASSESSED
   by rule `R-NA-MULTIJOB`) are not failed TCs: "its failures are its children's". They are left out
   (listed under Left out with that reason), not misses. A MultiJob row the review called ENV
   (`R-ENV-TRIGGER`, the trigger itself failed) stays counted: that is a real call.
2. **Failed TCs the pipeline gave up on (`areview.fallback`)**: the same MultiJob parents are left out,
   and so are IMAGE first calls: a baseline update is the owner's job, not something the pipeline can
   give up on.
3. **IMAGE calls that were only a baseline change (`areview.image-precision`)**: a note never changes a
   number (SPEC-unit-details §2.1, unchanged). New Needs your input card **"Was this IMAGE failure only
   a baseline change?"**, one per TC covering all its pending IMAGE calls, asked as soon as a call is
   pending (no wait). Answers: "Only a baseline change" → `facts.imageVerdict: baseline` (the call was
   right, hit); "More than a baseline change" → `facts.imageVerdict: not-baseline` (miss). Its own field,
   not the product `verdict`: "more than a baseline change" may be a script break, so it must not count
   as product evidence (code review H1). A reason is required (existing rule).
   Pending IMAGE units read "no hand verdict or baseline update yet · asked in Needs your input".
4. **Possible-prod cards complete enough to reproduce (`areview.field-completeness`)**: hit when every
   STR field is resolved **or** the call's own (not inherited) hand check reproduced it to a
   conclusive verdict (PASS / FAIL SCRIPT / FAIL ENV → `hand-pass`, FAIL PRODUCT → `product`). TC83617
   (2026-11-21, hand PASS) becomes a hit.
   **Hand checks that reached a verdict (`areviewhand.conclusive`)**: the bug was in the reader. Two
   runs on one review date share a row (`reporteditor:2026-11-21` and `-2`); between two own hand
   verdicts of the same day the later *file path* won, and `2026-11-21/` sorts after `2026-11-21-2/`,
   so the first run's INCONCLUSIVE beat the re-run's PASS (BCIN-9446_02). Now: own over inherited, then
   the later day, then the **later run** (run number), then the later file.
5. **Fixes**: each fix unit in "Show the N behind this" and each Fix episodes row shows the PR as a
   link with its opened and merged dates, and the Why says why the fix missed or is pending: failed
   again (date and what: a failure of the TC, a repeat fix, a revert, a second merged PR), abandoned
   (closed unmerged, stopped without code with the run's reason, or no activity for 14 days since
   the last activity), merged in the 14-day window (window end date), or still open.

## Out of scope

The executor view of `areviewhand.*` (a person's verdict does not count as the executor's) is kept.

## Verification

TDD per slice; gate `npx vitest run skills/harness-scorecard lib/tests/noBridgeSelector.test.mjs`;
real check on a scratch copy of the live data (collect + serve), with desktop and 390 px screenshots
of the changed panels under `output/playwright/harness-scorecard/`.
