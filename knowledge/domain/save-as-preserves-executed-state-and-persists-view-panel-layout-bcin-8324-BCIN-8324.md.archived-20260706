---
title: Save As preserves executed state and persists View-panel layout (BCIN-8324)
type: domain
tags: [report, library, authoring, save, view-filter, regression, i18n]
source: qa-plan-orchestrator/BCIN-8324
source_files: []
created_at: 2026-06-22T07:34:53.107Z
updated_at: 2026-06-22T07:34:53.107Z
status: draft
---


BCIN-8324 is a Library report-authoring improvement (target release 26.08) that changes "Save As" so it no longer re-runs the report. The executed state is preserved by mutating the report instance in place via redux and a URL `replaceState`, reusing the running instance (the single design model token is `reuseInstance`) instead of fetching a fresh saved object and forcing a full page refresh. Alongside this, View-menu panel visibility, position, and height are persisted with the report and restored on reopen. The change was requested by Bundesagentur für Arbeit (BfA) as a developer-parity expectation, so i18n coverage targets the German locale. The QA plan covers two parallel feature surfaces — FA (executed-state preservation / in-place mutation) and FB (view-panel visibility/position/height retention) — each with EndToEnd and Core Functional Flows scenarios, and all five acceptance criteria (AC1–AC5) map to `[AC<N>]`-tagged EndToEnd scenarios.

## Key Facts

- Save As on an executed report opens the new report already showing data — execution state is preserved, no re-run (AC1, AC3).
- The new report identity, name, and address are updated in place (redux + URL `replaceState`); reusing the running instance via `reuseInstance` avoids a full page refresh.
- View-menu panel visibility, position, and height are saved with the report and restored on reopen (AC2, AC4, AC5); hidden panels stay hidden, height and position are restored.
- Save As is authoring-mode only and gated by the Save-As privilege; it must NOT appear in consumption mode and a user without the privilege cannot perform it (negative-visibility coverage).
- All prompt types are covered with named fixtures: value (number/text/date/big-decimal), element-list, object, attribute-element, hierarchy/attribute-qualification, metric/expression-qualification, level, filter-selection, nested, personal-answer, required-vs-optional, and default-answer.
- Composition matrix spans report types (Normal / Cube / MDX / Freeform SQL / Python Query) and manipulations (Drill / Link / Derived Elements) each combined with Save As.
- Negative-of-positive coverage: unexecuted report stays paused (Save As must NOT force run — BCIN-7371 edge), original-report isolation, legacy-definition default panels, no-Save-As-privilege.
- Path parity: undo/redo cleared after Save As (`clearUndoRedoActions`), refresh keeps executed state, normal Save unchanged, plain run not regressed.
- Three cross-functional patterns were applied as 4 executable scenarios: error-dialog-dismiss clears in-flight loading state, rapid-click Save As modal idempotency, and post-save dirty-flag cleared atomically with persistence (×2).
- All 10 canonical QA layers present; executable scenario count grew 72 → 76 with the carried-in XF scenarios; no blocking findings.

## Related

- [[report-editor-selectors]]
- [[import-prompt-progress]]
- [[xf_post_save_dirty_flag_clearing_atomic_with_persistence]]
- [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]]
- [[xf_modal_trigger_must_be_idempotent_under_rapid_input]]
- [[xf_edit_transaction_and_pause_mode_state_clears_after_structural_mutation]]
- [[xf_browser_refresh_on_orphaned_navigation_state]]
- [[xf_validation_error_messages_localized_in_active_locale]]

## Evidence

- Jira: BCIN-8324 — "Improve the report authoring experience by not re-run the report after save as and retaining the view panels visibility, size" (AC1–AC5 mapped to EndToEnd scenarios).
- Confluence design: https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6386254068 — §1 view-panel scope, §3.1.1/§3.1.2 Save As paths, §5.1 REPORT TYPE + MANIPULATIONS.
- design_contracts_BCIN-8324.md — CT1–CT25 + CTE-PROMPT-GAP; `reuseInstance` present verbatim at leaf depth (line 189); CT13 undo/redo, CT22 §2.2 compatibility.
- coverage_ledger — §Permissions (Save-As privilege), §Error/Recovery, §Explicit Exclusions.
- jira_related_issues — BCFR-5385 (regression), BCIN-7371 (performance / unexecuted-report edge).
- Affected customer: Bundesagentur für Arbeit (BfA), German locale → i18n checkpoint.
- xf_audit.json — applied XF patterns at draft lines 292, 369, 378, 385.