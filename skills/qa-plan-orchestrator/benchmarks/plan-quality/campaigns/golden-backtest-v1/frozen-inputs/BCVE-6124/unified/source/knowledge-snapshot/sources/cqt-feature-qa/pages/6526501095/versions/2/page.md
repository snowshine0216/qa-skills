## 📊 QA Summary

### 1. Feature Overview

| Field | Value |
| --- | --- |
| Feature | BCIN-8324 |
| Release | 26.08 (release date 2026-08-14) |
| QA Owner | |
| SE Design | |
| UX Design | N/A |

### 2. Background & Solution

- **Background:** This feature addresses two intertwined goals in Report Authoring. First, to prevent re-execution of reports after a Save As operation. Second, to persist view-panel state (visibility, position, and height) across report sessions.
- **Problem 1 — Report re-execution after Save As:** When a user executes a report and then performs Save As under a new name, the newly saved report opens in a data-retrieval-paused state instead of retaining the executed results. This forces users to re-run the report, increases wait time, and disrupts the authoring workflow — a behavior inconsistent with Strategy Developer, where the report remains in executed mode after Save As. Affected customers: Bundesagentur für Arbeit (BfA, CS1013998, CS1014016).
- **Problem 2 — View panel settings not retained:** Customizations made via the View menu (toggling visibility of individual report panels) are not saved with the report. After reopening a report, all panels revert to their default selected state, requiring users to reconfigure the editor layout every time.
- **Solution:** The Save As flow is modified to avoid a full page refresh by reusing the current report instance. In web-dossier, `postSaveAsNewDossier` and `onSaveAsNewDossierCallbackAction` carry the new name; report-type Save As skips `viewSavedObject()` and updates redux/URL in place via `setCurrentDossierName`, `setReportEditorInfo`, `window.history.replaceState`, and `clearUndoRedoActions()`. In the report editor, `saveReport` API accepts `extraInfo.saveAsObjectId` to override `ui.reportId`; a `reuseInstance` flag is added to the re-prompt flow at Step 6 to prevent instance-mismatch errors. View-panel persistence mirrors the Dashboard approach, retaining panel open/closed state, position, and height for reports in authoring mode.
- **Out of Scope:** Report consumption and run-only mode are excluded; this feature is scoped to authoring mode only. Deep research and supporting-issue defect analysis were excluded by request. Internal I-Server save and execution code-path checks are owned by the counterpart I-Server QA plan.

### 3. Code Changes Summary

| Repository | PR | Type | Defects Fixed | Risk Level | Notes |
| --- | --- | --- | --- | --- | --- |
| mstr-modules/react-report-editor | #1587 | Feature PR | — | HIGH | Core feature implementation for BCIN-8324; also referenced in BCIN-7371 comments |
| mstr-modules/react-report-editor | #1592 | Feature PR | — | HIGH | View-panel persistence implementation (BCIN-7370) |
| mstr-kiai/web-dossier | #23785 | Feature PR | — | HIGH | Save As execution-state preservation — web-dossier (BCIN-7371) |
| mstr-kiai/web-dossier | #23796 | Feature PR | — | MEDIUM | Save As execution-state preservation — web-dossier follow-up (BCIN-7371) |
| mstr-kiai/server | #12920 | Feature PR | — | HIGH | I-Server design and implementation for Save As feature (BCFR-5384/5385) |
| mstr-kiai/binsource | #1225 | Feature PR | — | MEDIUM | I-Server implementation — binsource (BCFR-5385) |
| mstr-kiai/architect-service | #5984 | Feature PR | — | MEDIUM | I-Server implementation — architect-service (BCFR-5385) |
| mstr-kiai/server | #13077 | Defect Fix | BCFR-5685 | MEDIUM | Server-side fix: prevents blank Dashboard template Layout JSON from persisting to Report Layout XML |
| mstr-kiai/web-dossier | #23815 | Defect Fix | BCIN-9056 | MEDIUM | Fixes spurious Save As dialog appearing after Save As and report close |
| mstr-kiai/server | #12989 | Defect Fix | BCIN-9060 | HIGH | Server-side fix for "Index out of range" error when switching edit/filter/format tabs after Save As |
| mstr-kiai/architect-service | #6197 | Defect Fix | BCIN-9060 | HIGH | Architect-service fix accompanying server/12989 for BCIN-9060 index-out-of-range error |
| mstr-modules/react-report-editor | #1602 | Defect Fix | BCIN-9065 | MEDIUM | Frontend fix for persistent Save dialog appearing on second Save click after Save As |
| mstr-kiai/web-dossier | #23902 | Defect Fix | BCIN-9065 | MEDIUM | web-dossier companion fix for BCIN-9065 Save dialog regression |
| mstr-kiai/web-dossier | #23823 | Defect Fix | BCIN-9066 | LOW | Fixes report title not updating after drill-out/drill-back following Save As |
| mstr-modules/react-report-editor | #1595 | Defect Fix | BCIN-9067 | MEDIUM | Prevents view-panel switches from triggering undo/redo or unsaved-changes dialog |
| mstr-modules/react-report-editor | #1596 | Defect Fix | BCIN-9068 | LOW | Persists view panel width across browser refresh |
| mstr-modules/react-report-editor | #1594 | Defect Fix | BCIN-9072 | MEDIUM | Initial disable of seamless Save As for FFSQL/Python query reports |
| mstr-kiai/web-dossier | #23822 | Defect Fix | BCIN-9072 | MEDIUM | Gates reuse-instance check with `isSteamlessSaveAsSupported()` guard for FFSQL/Python reports |
| mstr-modules/react-report-editor | #1604 | Defect Fix | BCIN-9072 | LOW | Follow-up fix for BCIN-9072 seamless Save As disablement in react-report-editor |
| mstr-kiai/web-dossier | #23939 | Defect Fix | BCIN-9072 | MEDIUM | web-dossier follow-up for FFSQL/Python Save As disable |
| mstr-kiai/web-dossier | #24040 | Defect Fix | BCIN-9072 | MEDIUM | Additional web-dossier fix for BCIN-9072 FFSQL/Python Save As path |
| mstr-modules/react-report-editor | #1614 | Defect Fix | BCIN-9164 | MEDIUM | Frontend ACL check enhancement for Set As Template after Save As without write ACL |
| mstr-kiai/web-dossier | #23998 | Defect Fix | BCIN-9164 | HIGH | High-risk ACL check enhancement; changes permission evaluation path in web-dossier Save As flow |
| mstr-kiai/web-dossier | #23999 | Defect Fix | BCIN-9164 | MEDIUM | Companion ACL fix for BCIN-9164 Save As ACL check enhancement |
| mstr-modules/react-report-editor | #1613 | Defect Fix | BCIN-9171 | MEDIUM | Resets `isReportDirty`/`isViewTemplateDirty` flags when reportId changes, suppressing spurious save popup after Save As |
| mstr-modules/react-report-editor | #1618 | Defect Fix | BCIN-9173 | MEDIUM | Implements undo/redo history handling for view panel; fixes redo losing manipulation after panel switch |
| mstr-modules/react-report-editor | #1621 | Defect Fix | BCIN-9173 | LOW | Follow-up fix for BCIN-9173 undo/redo and view panel interaction |
| mstr-kiai/architect-service | #6265 | Defect Fix | BCIN-9198 | HIGH | Fixes missing destination folder error when saving subset report after initial save |

### 4. Overall QA Status

- **Test Status:** Pass
- **Total Scenarios:** 69 (P1: 24, P2: 45), organized across 9 QA plan sections covering E2E, core functional flows, error handling, regression, compatibility, security, i18n, accessibility, and performance.
- **Defect Yield:** 18 defects were identified and resolved during feature testing across the Save As execution-state preservation and view-panel persistence sub-features. All 18 defects are in Resolved/Done status as of this summary.
- **Key Defect Themes:** High-priority defects (P1) centered on post-Save As editor state corruption — including "Index out of range" errors on tab switching (BCIN-9060, BCIN-9063, BCIN-9064), persistent stale Save dialogs (BCIN-9056, BCIN-9065, BCIN-9171), template flag not applying (BCIN-9058), export cache errors (BCIN-9061), and undo/redo not clearing after Save As (BCIN-9173). Lower-priority defects (P3) covered view-panel width not persisting on refresh (BCIN-9068), report title drift after drill (BCIN-9066), and FFSQL/Python Save As path correctness (BCIN-9072).
- **Open Defects:** No open defects. All 18 defects identified in the defect analysis scope are in Resolved/Done status.

### 5. Defect Status Summary

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 0 | 0 |
| Resolved | 0 | 10 | 0 | 8 | 18 |
| Total | 0 | 10 | 0 | 8 | 18 |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch.

### 6. Test Coverage

- **EndToEnd (4 scenarios):** Three end-to-end happy-path journeys covering Save-As-stays-executed (opening the saved copy already showing data, re-opening from content listing, browser reload) and three view-panel-persistence journeys (hidden panels stay hidden after save+reopen, View menu selection is persisted, exact panel arrangement is restored). Panel resize and reposition E2E paths also covered.

- **Core Functional Flows (34 scenarios):** Covers the in-place editor update without full page reload; toolbar title and report identity update in place after Save As; Save As dialog flag handling (template, certified) both checked and unchecked; overwriting an existing report with confirmation and cancel paths; prompt option handling (keep current answers as default vs. discard, remove prompt flag). All 11 prompt types are covered: value (number, text, date, big-decimal), element list, object, attribute element, hierarchy qualification, metric qualification, level, filter-selection, nested prompts, personal answers, required vs. optional, and default-answer variations. Each prompt type is verified to stay executed and re-prompt without instance-mismatch error after Save As.

- **Error Handling / Recovery (5 scenarios):** Failed Save As (name conflict) leaves no stale dialog state; retry succeeds cleanly. Undo/redo stack is explicitly cleared after Save As with no pre-Save-As actions replayed. Save As on a never-executed report correctly leaves it in the paused state. Save As after session expiry produces a re-login prompt rather than silent failure or a corrupted editor. Error dialog dismiss after a failed Save As clears the in-flight loading indicator and restores full editor interactivity without a page reload (XF pattern: xf_error_dialog_dismiss_must_clear_inflight_loading_state).

- **Regression / Known Risks (18 scenarios):** Normal Save (not Save As) is verified to leave execution state unchanged against the pre-feature baseline. Original report isolation confirmed — no state from the saved-as copy leaks back. Adjacent authoring operations (add object, re-run, plain run) are verified not regressed. Combined panel+execution state (hide panel then Save As) preserves both together. All five report types (normal, cube, MDX, FFSQL, Python query) are regression-checked for post-Save-As execution state. Drill, link, and derived-elements interactions with Save As are covered. Legacy report definitions (lacking the persisted panel attribute) open cleanly with default panels and can be saved without corrupting the definition. Two XF patterns injected: rapid Save As clicks must not stack duplicate dialogs (xf_modal_trigger_must_be_idempotent_under_rapid_input); successful Save/Save As must atomically clear the dirty flag so an immediate close produces no confirm-to-save prompt (xf_post_save_dirty_flag_clearing_atomic_with_persistence).

- **Compatibility (1 scenario):** Workstation client compatibility verified.

- **Security (2 scenarios):** Privilege boundary tested — a user lacking Save As privilege (USR_NoSaveAs) cannot perform Save As. ACL check for Set As Template after Save As from a report without write ACL is verified correct (addressed by BCIN-9164 fix).

- **i18n (1 scenario):** Locale-aware verification performed using the German locale environment (ENV_LibraryLocaleGerman) for the affected BfA customer.

- **Accessibility (2 scenarios):** Accessibility coverage for the Save As dialog and View menu panel toggle interactions.

- **Performance / Resilience (2 scenarios):** Performance and resilience scenarios covering Save As response under load and view-panel persistence latency.
- **Workstation**: check save as / save for new report edtior flag on / off.

### 7. Performance

N/A.

### 8. Security / Compliance

- **Privilege boundary enforcement:** A user account without Save As privilege (USR_NoSaveAs) is blocked from performing Save As on reports; the QA plan includes explicit negative coverage for this boundary.
- **ACL check integrity after Save As:** BCIN-9164 identified that after Save As from a report the user does not own (no write ACL), the Set As Template option was incorrectly disabled on the new report. The fix (react-report-editor #1614, web-dossier #23998, #23999) corrects the permission evaluation path; this high-risk change was verified in the defect fix cycle.
- **Session expiry handling:** Save As initiated after the Library session expires produces a re-login prompt rather than a silent data-loss or silent no-op; no credentials or report content are exposed in the error path.
- **No new data access controls added:** This feature does not introduce new privilege types, new ACL rules, or new data classification boundaries beyond the existing Save As permission model.

### 9. Regression Testing

- **Original report isolation:** After Save As, the original report retains its name, identity, and saved state with no state leakage from the saved-as copy.
- **Adjacent authoring operations:** Adding objects to the grid, re-running, and performing plain runs on a saved-as report all behave normally with no disruption from the in-place editor update mechanism.
- **Cross-report-type regression:** All five report types (normal, cube, MDX, FFSQL, Python query) confirmed to open in executed state after Save As. FFSQL and Python query reports fall back to the legacy (non-seamless) Save As path, which is the expected behavior per BCIN-9072.
- **Legacy definition backward compatibility:** Reports saved before the feature (lacking the persisted view-panel attribute) open with default panels and no corruption; saving them adds the panel state without breaking the definition.
- **Undo/redo regression:** Undo and redo history is confirmed empty after Save As; no pre-Save-As actions are replayed on the saved-as report.
- **Dirty flag regression:** Both Save and Save As atomically clear the dirty flag so an immediate close produces no spurious confirm-to-save prompt (XF: xf_post_save_dirty_flag_clearing_atomic_with_persistence).
- **Rapid-click idempotency:** Rapid repeat clicks on File &rarr; Save As produce exactly one dialog, not stacked duplicates (XF: xf_modal_trigger_must_be_idempotent_under_rapid_input).

### 10. Automation Coverage

will be done in Q3.

### 11. Known Limitations

- **FFSQL and Python query reports use legacy Save As path:** Seamless Save As (reuse-instance, no full page reload) is deliberately disabled for Freeform SQL and Python query reports (BCIN-9072). These report types fall back to the original Save As flow, which performs a full page refresh and does not retain the executed state. This is an accepted design limitation for the 26.08 release.
- **Authoring mode only:** The view-panel persistence and Save-As-stays-executed features are scoped to reports in Library authoring mode. Report consumption and run-only mode are out of scope; panel and execution state behavior in those contexts is unchanged.
- **Legacy report definitions:** Reports saved before this feature lacks the persisted view-panel XML attribute. On first open with the new code, legacy reports display default panel layout rather than any prior layout. Panel state begins persisting after the first Save performed with the updated code.
- **I-Server regression boundary:** Internal I-Server save and execution code-path checks (BCFR-5384, BCFR-5385 scope) are owned by the counterpart I-Server QA plan. This Library QA summary covers the user-observable Library surface only; coordination with the I-Server plan is required to ensure no boundary gap.