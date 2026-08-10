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
Exit: 0
Manifest: output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-manifest.json
Screenshots:
- output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-published-domain-save-as-state.png
- output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-rejected-domain-snapshot-email.png
```

The initial failed run exposed a client-render lifecycle race: `page.goto()` completed before the Inventory list rendered. The corrected evidence helper waits for each API-selected, escaped `.inventory-row[data-id="…"]` to attach, then still requires exactly one match. It does not match by title, alter the API response, or fabricate projection data.

## Captured Inventory evidence

| Artifact ID | API status | API digest | Screenshot |
|---|---|---|---|
| `domain:save-as-state` | `published` | `sha256:666218d6c8677769b855de5c3c4fef0c9a954f160193ab3a49db141e36c6df88` | `output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-published-domain-save-as-state.png` |
| `domain:snapshot-email` | `rejected` | `sha256:a629fb9d68ce606ce6bb9730a45fb94316e5a7fbcf068c615c4223b03a529235` | `output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-rejected-domain-snapshot-email.png` |

The manifest records these same unmodified `/api/artifacts` values at `output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-manifest.json`.

## Human gate

- Inventory evidence reviewed by: Codex user (xuyin)
- Decision: accepted
- Recorded at: 2026-08-10T13:11:14+08:00
- Notes: “go ahead”. The user accepted the current Inventory site in this chat and authorized the remaining implementation after review of the valid captured artifacts above and `inventory-current-manifest.json`.

## Concerns

- The four focused suites pass their current expectations, but those expectations still encode superseded Feedback and `review-action` behavior; passing them does not satisfy the corrected design.
