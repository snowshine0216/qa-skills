---
id: workflow/cross-spec-fix-separate-pr
category: workflow
layer: workflow
error_signatures:
  - "page-object"
  - "BasePage"
  - "ReportToolbar"
spec_globs: []
severity: spec-fixable
confidence: 0.7
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
A fix that touches a page-object file (e.g. `pageObjects/report/reportEditor/ReportToolbar.js`) likely affects every spec that imports that page-object. Bundling such a fix into the fix-batch PR risks regressing tests not under fix in this batch.

Source from S13 of the 2026-05-07 fix-batch session.

# Strategy
Extract the page-object change into its own commit — and ideally a separate PR — with a wider regression run before merging. The fix-batch PR keeps spec-only changes that are scoped to the TCs in this batch.

# Known limitations
Adds operator overhead. Skip when the page-object change is one isolated method only used by the spec being fixed.

# Example fix
TC97485_22 wrapper-click fix — commit `22fb927` was kept on the batch branch but flagged for separate-PR review.
