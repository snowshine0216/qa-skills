# Stage 3 Verification — Consolidated Review Lifecycle

**Branch:** `codex/knowledge-ops-design-source-s3`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-04

## TDD evidence

- State-machine red: the new lifecycle suite failed because review derivation and transition validation did not exist.
- State-machine green: fresh, required request, reload, retraction, approval, rejection, stale digest, system, immutable, processed, and rejected cases pass with immutable inputs.
- API red/green: unknown fields originally inherited the generic “unknown” 404 mapping; route classification now returns 400 for invalid mutations while retaining 404 for unknown resources.
- Browser red/green: required-note errors initially stayed rendered after typing; immutable rerender now clears the error immediately while preserving the caret. Accessible action targeting was tightened to avoid ambiguity with rejected inventory rows.

## Automated verification

| Check | Result |
|---|---|
| Review lifecycle/API focused contract | 3 files passed, 10 tests passed with 8 unrelated skips. |
| Dashboard governance regression surface | 6 files passed, 28 tests passed. |
| Desktop MX-01 governance contract | 9/9 passed, zero retries. |
| Direct system/immutable API denial | Passed with unchanged source bytes and append-only event assertions. |
| Full repository release gate | Vitest: 1,508 files passed and 1 skipped; 17,658 tests passed and 12 skipped. Isolation: 12 suites. Bats: 151 with 2 intentional skips. Cleanup: 13 passed. |

## Browser evidence

| State | Artifact | Inspection |
|---|---|---|
| Required validation | `output/playwright/knowledge-ops/v1/production/stage-3-request-validation-MX-01.png` | Required field, red error, and Submit action are visually unmistakable without obscuring the artifact context. |
| Active request | `output/playwright/knowledge-ops/v1/production/stage-3-active-request-MX-01.png` | The active reason is prominent and available actions correctly change to Approve, Retract, and Reject. |
| Retraction Activity | `output/playwright/knowledge-ops/v1/production/stage-3-retracted-activity-MX-01.png` | Request and retraction remain as separate chronological events with the preservation consequence visible. |
| Approved state | `output/playwright/knowledge-ops/v1/production/stage-3-approved-MX-01.png` | The terminal state is explicit and does not imply automatic publication or application. |
| Rejected state | `output/playwright/knowledge-ops/v1/production/stage-3-rejected-MX-01.png` | The candidate is marked rejected while evidence preservation remains explicit. |

All listed captures were opened at original resolution. Modal hierarchy, focus emphasis, required validation, active-request contrast, and Activity density were inspected with no clipping or ambiguous primary action.

## Milestone result

Review is consolidated into the Inventory detail window. Request changes requires meaningful text, persists after reload, clears its error immediately on edit, and can be retracted through a new append-only event. Approval/rejection replace active requests, never mutate corpus bytes, and describe their actual consequences. System, processed, rejected, and otherwise immutable records expose no available actions and direct API calls are denied.

Release `0.16.15.0` passed all four repository gates.
