---
title: "Prompt Element Import, Web SDK Prompt Model, Hierarchy & Tree-View Element Browsing, Cross-Page Copy, Modern Grid Row Sets, Open/Edit in New Tab, Export Content Macros, and Save As State Preservation"
type: domain
tags: ""
source: qa-plan-orchestrator/BCED-4945
source_files: []
source_history: ""
created_at: 2026-04-10T14:30:00Z
updated_at: 2026-07-06T06:09:39.327Z
status: reviewed
---


This article consolidates several MicroStrategy Library report-authoring domains: the Web SDK prompt model, prompt element import, flat and tree-view element browsing, cross-page selector/group copy, Modern Grid Row Sets, Open/Edit in New Tab, Export Content Macros, and Save As executed-state preservation with View-panel layout retention. Together these cover how prompts are modeled and resolved at runtime, how prompt answers and elements are browsed and imported, how selectors and groups copy across pages, how grid row sets and new-tab authoring behave, how Report SQL and Report Details macros render into Excel/Google Sheets exports, and how Save As (BCIN-8324, target 26.08) preserves a running instance without a re-run while persisting View-menu panel state.

## Key Facts

### Web SDK prompt model
- Five prompt types in `EnumWebPromptType`, each answered against a `WebPrompt` base interface with type-specific sub-interfaces (value, element-list, object, expression/hierarchy, level).
- Prompts resolve through a runtime lifecycle: unresolved → collected answer → resolved instance; an open (unanswered) prompt keeps the report paused.
- The `{&PromptN&}` token references a prompt positionally in derived/expression contexts and is substituted at resolution time.

### Prompt element import (BCED-4945)
- Of the six authoring prompt types, exactly 2 support the "Allow element import" option; the other four do not expose it.
- Element import feeds a user-supplied element set into the prompt answer rather than requiring interactive browse/select.

### Element browsing — flat and tree view
- Flat (list) element browsing: BCIN-7624.
- Hierarchy / tree-view element browsing: BCIN-8099.

### Cross-page Copy Selector / Group (BCED-4819)
- A selector or group can be copied from one page and pasted onto another; the copy carries the selector/group definition across page boundaries.

### Modern Grid Row Sets (BCIN-3830)
- Modern Grid supports row sets as a distinct row-organization construct.

### Open / Edit in New Tab (BCIN-8039)
- Reports support Open in New Tab and Edit in New Tab, launching the target in a separate browser tab.

### Export Content Macros (BCVE-8234)
- Two content macros in exports: **Report SQL** and **Report Details**, available in both Excel and Google Sheets export.
- Inserted via the **Insert Auto-text** field family; macros can be placed in header or footer.
- Content-fidelity oracles: exported **Report SQL** must equal the SQL View mode output; exported **Report Details** must equal the BIWeb Report Details page.
- Excel and Google Sheets are **separate code paths** — each must be verified independently.
- Acceptance criteria AC1–AC3; conformance tests CT1–CT6; i18n key-flash guard applies (localized keys must not flash raw before localization resolves).
- Feature is OOTB (out of the box) with **no feature flag**; total 51 scenarios.

### Save As executed-state preservation & view-panel retention (BCIN-8324)
- Save As on an **executed** report opens the new report already showing data — execution state is preserved with no re-run (AC1, AC3).
- New report identity, name, and address are updated **in place** via redux plus URL `replaceState`; the running instance is reused via the design-model token `reuseInstance`, avoiding a full page refresh (contrast: the pre-change behavior fetched a fresh saved object and forced a full page refresh).
- View-menu panel **visibility, position, and height** are saved with the report and restored on reopen (AC2, AC4, AC5); hidden panels stay hidden.
- Save As is **authoring-mode only**, gated by the Save-As privilege; it must NOT appear in consumption mode (negative-visibility coverage).
- All prompt types covered with named fixtures: value (number / text / date / big-decimal), element-list, object, attribute-element, hierarchy/attribute-qual, metric/expression-qual, level, filter-selection, nested, personal-answer, required-vs-optional, and default-answer.
- Composition matrix: report types (Normal / Cube / MDX / Freeform SQL / Python Query) × manipulations (Drill / Link / Derived Elements), each combined with Save As.
- Negative-of-positive coverage: an **unexecuted** report stays paused (Save As must NOT force a run — the BCIN-7371 edge), original-report isolation, legacy-definition default panels, and no-Save-As-privilege.
- Path parity: undo/redo is cleared after Save As (`clearUndoRedoActions`); refresh keeps executed state; normal Save is unchanged; a plain run is not regressed.
- Three cross-functional patterns applied as 4 executable scenarios: error-dialog-dismiss clears in-flight loading state, rapid-click Save As modal idempotency, and post-save dirty-flag cleared atomically with persistence (×2).
- All 10 canonical QA layers present; executable scenario count grows 72 → 76 with carried-in cross-functional (XF) scenarios; no blocking findings.
- Customer origin: requested by **Bundesagentur für Arbeit (BfA)**, driving German-locale i18n coverage. Two feature surfaces — **FA** (executed-state preservation / in-place mutation) and **FB** (view-panel visibility/position/height retention).

## Related
- [[web_sdk_prompt_model]]
- [[data_explorer_element_browsing]]
- [[cross_page_selector_group_copy]]
- [[modern_grid_row_sets]]
- [[open_edit_in_new_tab]]
- [[report-editor-selectors]]
- [[xf_i18n_key_must_not_flash_raw_before_localization_resolves]]
- [[xf_validation_error_messages_localized_in_active_locale]]
- [[xf_export_pipeline_row_partition_parity_matrix]]
- [[xf_post_save_dirty_flag_clearing_atomic_with_persistence]]
- [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]]
- [[xf_modal_trigger_must_be_idempotent_under_rapid_input]]
- [[xf_edit_transaction_and_pause_mode_state_clears_after_structural_mutation]]
- [[xf_browser_refresh_on_orphaned_navigation_state]]

## Evidence
- Jira BCED-4945 (prompt element import).
- Jira BCIN-7624 (flat element browsing); BCIN-8099 (tree-view / hierarchy element browsing).
- Jira BCED-4819 (cross-page Copy Selector/Group).
- Jira BCIN-3830 (Modern Grid Row Sets).
- Jira BCIN-8039 (Open/Edit in New Tab).
- Jira BCVE-8234 (Export Content Macros — Report SQL + Report Details, Excel/Google Sheets, Insert Auto-text, AC1–AC3, CT1–CT6, 51 scenarios).
- Web SDK reference: `EnumWebPromptType` (five types), `WebPrompt` base + sub-interfaces, `{&PromptN&}` token, runtime resolution lifecycle.
- Jira BCIN-8324 (Save As executed-state preservation and View-panel layout retention, target release 26.08).
- Confluence design: https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6386254068
- `design_contracts_BCIN-8324.md` — CT1–CT25 plus CTE-PROMPT-GAP; `reuseInstance` verbatim line 189; CT13 (undo/redo); CT22 §2.2 (compatibility).
- `coverage_ledger` (BCIN-8324) — Save-As privilege, Error/Recovery, Explicit Exclusions.
- `jira_related_issues` — BCFR-5385 (regression), BCIN-7371 (performance / unexecuted-report edge).
- Customer: Bundesagentur für Arbeit (BfA), German locale i18n.
- `xf_audit.json` — applied lines 292 / 369 / 378 / 385.

## Usage
- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0