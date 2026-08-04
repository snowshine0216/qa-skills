# Stage 6 Verification — Arbitrary Retrieval, Required Feedback, and Unified Activity

**Branch:** `codex/knowledge-ops-design-source-s6`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-05

## TDD evidence

- Ranking red: seven retrieval tests failed because the existing module exposed only evaluation-case replay and no `rankInventory()` contract.
- Ranking green: arbitrary tokenization, weighted explanations, stable tie ordering, limits, empty-query validation, and exclusion of system/pending/update/rejected records pass.
- Feedback red/green: retrieval query/result context was initially dropped from the hash-chained event; it is now validated and preserved without altering retrieval inputs.
- API red/green: the old `{run_id, case_id}` endpoint rejected `{query, limit}`; exact retrieval and required-feedback schemas now pass and prove identical before/after results.
- Browser red/green: first-pass expectations used display names from the design seed rather than normalized fixture titles, and the complete journey selected a non-governable update record. Contracts now assert the real indexed records and use two governable candidates for terminal approve/reject events.

## Automated verification

| Check | Result |
|---|---|
| Ranking, feedback, and journal | 3 files, 16 tests passed. |
| Retrieval, feedback, and Activity API | 2 focused tests passed with 12 unrelated server tests skipped. |
| Desktop MX-01 contract | 8/8 passed, zero retries. |
| Mobile MX-04 contract | 8/8 passed, zero retries. |
| Patch and module syntax hygiene | `git diff --check` and explicit module syntax checks exited 0. |
| Full repository release gate | 1,511 Vitest files passed with 1 skipped; 17,683 tests passed with 12 skipped; 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed. |

## Browser evidence

| State | Artifact | Inspection |
|---|---|---|
| Ranked retrieval | `output/playwright/knowledge-ops/v1/production/stage-6-retrieval-results-MX-01.png` | Query, result count, deterministic rank/score, exact source, and title/tag/body explanations scan clearly without a case dropdown. |
| Required feedback | `output/playwright/knowledge-ops/v1/production/stage-6-feedback-validation-MX-04.png` | Context and required error remain visible with focused mobile actions. |
| Non-mutating consequence | `output/playwright/knowledge-ops/v1/production/stage-6-feedback-success-MX-04.png` | Success explicitly says ranking and knowledge are unchanged and the note was appended to Activity. |
| Complete Activity | `output/playwright/knowledge-ops/v1/production/stage-6-unified-activity-MX-01.png` | Request, retract, approve, reject, sync, evaluation, and feedback events appear in append order. |
| Mobile Activity | `output/playwright/knowledge-ops/v1/production/stage-6-unified-activity-MX-04.png` | Full chronology remains readable with wrapped IDs and no body overflow. |

All screenshots were opened at original resolution. Desktop density, mobile form/action reachability, modal contrast, explanations, chronology, retraction preservation, and overflow were inspected.

## Milestone result

Retrieval now accepts any valid local query and returns only approved searchable inventory with deterministic match explanations. Artifact details and references reuse the Inventory windows. Feedback requires an explanation, records exact context, changes neither corpus nor ranking, and appears with review/sync/evaluation history in one append-only Activity chronology.
