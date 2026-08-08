# Final Matrix Contract Fix Report

## Scope

Resolved the three current MX-01 design-parity failures without changing production CSS, visual thresholds, required 44px targets, or production Draft actions.

## Root Causes And Fixes

| Matrix case | Root cause | Correction |
| --- | --- | --- |
| `PW-SHELL-001` | The served design oracle retained 40px icon controls and no 44px minimum for topbar controls, so its header capture no longer had production dimensions. | Updated the reference shell, topbar, search, generic button, and icon-button geometry to the current accessibility contract. |
| `PW-HELP-001` | The oracle Help close button did not inherit the production 44px minimum, creating a `0.00720294870712698` header pixel difference. | The same oracle control contract gives the close action its 44px minimum. The existing `0.001` threshold is unchanged. |
| `PW-FEED-INV-001` | The test treated only Needs review as governable. Draft correctly has `Promote`, `Request changes`, and `Reject`; Needs review has `Approve`, `Request changes`, and `Reject`. | Replaced the boolean assertion with exact per-status action sequences, including terminal and system cases with no governance actions. |

## Evidence

- RED: `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --project=MX-01 --grep='PW-SHELL-001|PW-HELP-001|PW-FEED-INV-001'` failed all three cases before the fix.
- RED: `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs` failed the new 44px oracle contract test before the oracle update.
- GREEN: the same focused Playwright command passed `3/3` after the fix.
- GREEN: `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs` passed `18/18` after the fix.
- GREEN: `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/reviewLifecycle.test.mjs` passed `34/34`.
- GREEN: `npm test` completed successfully.
- Visual inspection: regenerated `output/playwright/knowledge-ops/v1/oracle/stage-1-shell-MX-01.png`, `production/stage-1-shell-MX-01.png`, `oracle/stage-1-help-MX-01.png`, and `production/stage-1-help-MX-01.png` show aligned topbar and Help-header controls. No actual visual regression was found. The Draft action sequence is asserted in the passing focused browser flow.
- Draft modal inspection: `output/playwright/knowledge-ops/v1/production/stage-1-draft-actions-MX-01.png` visibly shows `Promote`, `Request changes`, and `Reject` with no clipping or overlap.

## Production Impact

Production CSS was not changed. The failure was a stale oracle/test-contract mismatch, not a rendered product defect.
