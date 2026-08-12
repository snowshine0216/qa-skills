| | BCVE-6862 |
| --- | --- |
| Release | 26.08 |
| QA Owner | Peipei (Emma) Chen |
| SE Design / SE owner | N/A (no SE design page linked to this ticket) |

# QA Plan

- 📎 [26.08 Feature QA Plan - BCVE- 6862 - Incremental.xmind](attachments/26.08 Feature QA Plan - BCVE- 6862 - Incremental.xmind)
- P1 cases are covered by the Product team; P2/P3 cases are covered by the QA team.

# QA Summary

## Code Changes

- **Problem:** Incremental rendering support for Bar, Line, Area, and Combo charts, as well as Matrix Graph in Library, was released as a preview feature in 26.07 behind a feature flag. The feature flag is **off by default**.

- **Core changes:** Added feature-flag support for BI Web and the new export engine.
- Turned on the feature flag for Graph Matrix virtualization by default for Library Web, BI Web, and the new export engine.
- Fixed two defects related to Graph Matrix virtualization.

## E2E: End-to-End & FUN: Functionality

**Pass.** Validated key workflows in Library Web and BI Web.

- Confirmed that the feature flag is on by default in Library Web and BI Web.
- Verified incremental rendering for Bar, Line, Combo, and Matrix charts with large datasets when the feature flag is on.
- Verified that incremental rendering is disabled when the feature flag is manually turned off.
- Confirmed fixes for the two defects.

Defect analysis:

- Confirmed fixes for two defects; no new defects were reported during testing.

Detailed test cases: Please refer to the QA Plan section.

## CER: Platform Certification

**Pass.** Validated key workflows against Library Web, BI Web, and Workstation. The mobile app is out of scope.

## INT: Internationalization

**N/A.** No new UI strings are called out in the ticket description or linked PRs for this rendering change.

## ACS: Accessibility / SEC: Security

**N/A.** No new accessibility requirements or security input surfaces are introduced by this client-side rendering change; no CSP or storage changes were identified.

## PER: Performance

**N/A.** Performance testing was performed in the 26.07 release for BCVE-8609.

## STA: Stability

**N/A.** Stability testing was performed in the 26.07 release for BCVE-8609.

## UPG: Upgrade and Compatibility

**Pass.** The feature flag is on by default for the new release.

## AUTO: Automation

- **Automation Coverage:** Automation has been added for the preview feature BCVE-8609; no additional automation is needed.

## Scope / Known Limitations

- Android and iOS are explicitly out of scope.