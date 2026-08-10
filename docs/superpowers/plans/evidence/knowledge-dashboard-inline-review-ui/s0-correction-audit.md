# Stage 0 correction audit — Knowledge Dashboard inline review UI

**Scope:** Current integration-branch implementation, inspected before any corrected-spec production changes.

## Per-file dispositions

| Area | Current evidence | Corrected-spec disposition | Reason |
|---|---|---|---|
| `reviewCenterPresentation.js` action list | `feedback` is present | replace | resolver must filter `feedback` and `open` |
| `renderArtifactDetail.js` | Record feedback/review-specific action markup | replace | rationale/actions need shared direct-inline contract |
| `renderReviewCenter.js` | Queue action/rationale markup | replace | controls require ready matching preview and no Open/Feedback |
| `reviewCenterController.js` | `review-action` modal submission | replace | direct inline immutable attempts are required |
| Feedback tab/API/storage | existing | retain | correction explicitly preserves it |
| Lineage reference controls | existing | retain | Queue Open removal does not apply here |
| `tools/knowledge-dashboard/static/reviewCenterPresentation.js` | `actionsForReviewRow` lists `feedback`, permits it with `feedback_allowed`, and has no shared filter for legacy `open`. | replace | own the shared pure governance resolver, filtering feedback/open while preserving projected eligible review actions and Draft Promote. |
| `tools/knowledge-dashboard/static/renderArtifactDetail.js` | `feedbackPane` renders Record feedback and `governancePane` renders separate action markup with a request-mode textarea. | replace | remove only Record feedback and render digest-bound Update rationale plus resolver actions in Knowledge content, with no second dialog. |
| `tools/knowledge-dashboard/static/renderReviewCenter.js` | Queue buttons come from legacy action list; textarea only checks non-empty rationale and does not enforce a ready matching preview. | replace | use the resolver; remove Queue Feedback/Open; gate actions on expanded ready matching preview and render the shared inline status contract. |
| `tools/knowledge-dashboard/static/reviewCenterController.js` | `openActionDialog`, `confirmAction`, and stale recovery are all scoped to `review-action`; feedback mutation remains mixed into the action mutation path. | replace | submit immutable direct-inline attempts with correct retry/stale semantics; preserve Feedback API/storage independently. |
| `tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs` | Covers special eligibility and row state, but does not assert corrected cross-surface feedback/open filtering or the full state matrix. | replace | add resolver parity regression coverage. |
| `tools/knowledge-dashboard/test/reviewCenterController.test.mjs` | Covers the `review-action` dialog, comment handling, stale refresh, and queue preview behavior. | replace | replace modal-path expectations with direct-inline payload, retry-ID, stale/conflict, and coordinated-refresh coverage. |
| `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs` | Verifies the prior control placement and review-area rendering. | replace | assert exact content-pane rationale/actions, no Record feedback, and no confirmation modal path. |
| `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs` | Includes Queue Open removal and legacy Feedback/action-dialog expectations. | replace | retain the relevant Queue/Open assertion, replace legacy Feedback/modal assertions, and add ready-preview plus parity coverage. |

## Baseline commands and actual outputs

```text
$ npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs

 RUN  v4.1.10 /Users/xuyin/.codex/worktrees/a199/qa-skills

 Test Files  4 passed (4)
      Tests  54 passed (54)
   Start at  13:07:14
   Duration  233ms (transform 61ms, setup 37ms, import 77ms, tests 17ms, environment 0ms)
```

```text
$ node output/playwright/knowledge-review-center/inline-review-ui/s0/capture-current-inventory.mjs
Error: Expected one Inventory row for domain:save-as-state
    at .../capture-current-inventory.mjs:26:40
Node.js v25.8.1
Exit: 1
```

The evidence helper is intentionally exact and fails rather than matching a row by title or inventing an artifact. No manifest or screenshots were written. Expected screenshot paths, when the helper's Inventory readiness precondition is satisfied, are under `output/playwright/knowledge-review-center/inline-review-ui/s0/` and are named `inventory-current-<status>-<artifact-id>.png`.

## Human gate

- Inventory evidence reviewed by: Codex user (xuyin)
- Decision: accepted
- Recorded at: 2026-08-10T13:07:39+08:00
- Notes: “go ahead”. The user accepted the current Inventory site in this chat and authorized the remaining implementation. The baseline capture helper's explicit identity check currently fails before it can produce screenshots; this is a recorded evidence concern for Task 1, not a substituted visual acceptance.

## Concerns

- The current helper reaches the fixture API but observes zero matching `.inventory-row[data-id="domain:save-as-state"]` elements immediately after navigation. It did not loosen identity matching or modify production UI to force evidence generation.
- The four focused suites pass their current expectations, but those expectations still encode superseded Feedback and `review-action` behavior; passing them does not satisfy the corrected design.
