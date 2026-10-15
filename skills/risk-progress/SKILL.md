---
name: risk-progress
disable-model-invocation: true
description: Manually record and review supplied substantive progress and project scoped evidence-backed concern aging.
version: 0.1.0
command: bash skills/risk-progress/scripts/run.sh
---

# Risk and progress

Invoke this manual workflow with explicitly supplied permitted sanitized evidence.
Run `bin/qa-skills run risk-progress --help` for the operation list and
`bin/qa-skills run risk-progress --self-test` to check entrypoint loading.
For recording, review, correction or projection, read
[the manual contract](references/contracts/manual.md) before constructing input.

Present concern identity, linked work/Jira scope, actual source event time,
classification, current review, aging, credible triggers, source coverage and gaps.
Offer exact-revision acceptance, correction, rejection or deferral. Read the saved
revision after persistence; reuse unchanged reviewed facts. A correction appends
pending lineage and requires new review. Concurrent or changed-source conflicts
require an explicit reread and reconciliation.

Calendar aging uses qualified reviewed source history. Exactly fourteen days is
not stalled. Routine activity does not reset age. Incomplete history stays unknown.
Keep negative FC verdicts and original limitations visible. Review acknowledges
evidence; it supplies no absent proof or customer resolution.

This workflow creates no notification or recurring task. Actual source acquisition,
principal entitlement, calendars, live customer checks and release readiness need
their own permitted evidence. Exit 0 means the manual operation completed.
