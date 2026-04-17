# Jira Related Issues: BCIN-7289

## Purpose
QA-relevance analysis for each child and linked issue under BCIN-7289.

---

## Key Delivery Stories

### BCIN-7603 — Enhancements in Workstation (Done, Michal Kowalik)
**Description**: Two Workstation-side changes to adopt the new embedding Report editor:
1. Add a new **preference** to toggle the new report editor
2. When multiple editors are registered for the same object type, fall back to the next registered editor in sequence if the first fails

**QA Relevance**:
- Test the Workstation preference toggle: enabling/disabling the new editor should switch between embedding and classic editor
- Test editor fallback: simulate failure of the first editor; confirm fallback to next registered editor works correctly
- Regression: existing classic editor workflows must be unaffected when preference is set to classic
- GitHub PR: workstation-windows#4811 merged into m2021

### BCIN-7618 — Delivery Work (To Do, Kai Wang)
**Description**: i18n product strings update.
**QA Relevance**:
- Verify translated strings appear correctly in relevant locales after product strings PR (mstr-kiai/productstrings#15176 merged to next)
- Key titles: "New Intelligent Cube Report", "Blank Report", "Report Builder"

### BCIN-7625 — Stop DevOps Observers on Report Workstation Plugin (To Do, Zhou Wang)
**Description**: Post-code-freeze task to stop monitoring `react-report-editor` module for auto version bumps.
**QA Relevance**: Operational/DevOps only; out of scope for user-facing QA testing.

---

## Open Defects (To Do Status)

### BCIN-7799 — Loading indicator loops after 'Resume Data Retrieval' (To Do, Wei Irene Jiang)
**Scenario**: Create a report using the 'Airline Dataset' cube → add attribute → click 'Resume Data Retrieval' → loading indicator keeps displaying.
**QA Risk**: High — core data retrieval flow. Possible race condition in loading state management after embedding migration.
**Test Focus**: Resume Data Retrieval operation; loading indicator lifecycle; cancellation paths.

### BCIN-7722 — i18n: Window titles not translated (To Do, Haocan Xu)
**Scenario**: Window titles "New Intelligent Cube Report", "Blank Report", "Report Builder" not correctly translated.
**QA Risk**: Medium — localization regression. All new window title strings.
**Test Focus**: All locales, especially non-English, for all newly introduced window titles.

### BCIN-7721 — i18n: Object Browser attribute/metric labels not translated in Chinese (To Do, Haocan Xu)
**Scenario**: In Chinese locale, Object Browser shows untranslated attribute/metric labels.
**QA Risk**: Medium — Chinese locale regression.
**Test Focus**: zh-CN locale; Object Browser content in Report Builder.

### BCIN-7709 — Multiple confirm-to-close popups when clicking X rapidly (To Do, Kai Wang)
**Scenario**: Clicking X button multiple times in succession opens multiple "confirm to close" popups simultaneously.
**QA Risk**: Medium — UX/UI regression; window state management.
**Test Focus**: X button debounce; single-popup guarantee; rapid click scenarios.

---

## Done Defects (Regression Coverage Required)

### BCIN-7733 — Double-click edit shows empty native top menu
**Test Focus**: Open existing report → double-click to edit → verify top menu populated correctly.

### BCIN-7730 — Template + prompt + pause mode not prompting user
**Test Focus**: Create report from template with prompt configured as pause mode → confirm prompt dialog appears.

### BCIN-7727 — Prompt element load failure after folder double-click
**Test Focus**: Open prompt → navigate to folder via double-click → verify elements load correctly.

### BCIN-7724 — 400 error when replacing report
**Test Focus**: Replace report operation via context menu → no 400 error.

### BCIN-7720 — i18n: Confirm/Cancel buttons in convert-to-cube/datamart dialog not translated
**Test Focus**: Convert-to-cube and convert-to-datamart flows in non-English locale → confirm button translations.

### BCIN-7719 — New Intelligent Cube Report window title mismatch and no post-save update
**Test Focus**: Create new Intelligent Cube Report → verify title reads "New Intelligent Cube Report"; save report → verify title updates to saved name.

### BCIN-7708 — Close confirmation not shown when prompt editor is open
**Test Focus**: Open report editor → enter prompt editor → click X → confirm close dialog appears.

### BCIN-7707 — Prompt answers persisted after save-as + discard
**Test Focus**: Save as report with prompt → discard current prompt answer → reopen → verify no stale prompt answers.

### BCIN-7698 — Loading loops after dismissing "cannot remove attribute due to view filter" error
**Test Focus**: Add attribute that conflicts with view filter → dismiss error dialog → verify editor recovers (not stuck loading).

### BCIN-7695 — Copy SQL tooltip not shown in new editor
**Test Focus**: In new embedding editor → verify Copy SQL button tooltip appears on hover.

### BCIN-7693 — Session expiry error is "unknown"; dismiss causes infinite loading
**Test Focus**: Simulate session timeout in new report editor → error message is meaningful; dismiss restores usable state (not stuck loading).

### BCIN-7691 — Spurious save confirmation on close after already saved
**Test Focus**: Create report → choose data retrieval mode → save to folder → click X → confirm NO save dialog appears (already saved).

### BCIN-7688 — Set-as-template checkbox disabled on first save of new report
**Test Focus**: Create new report → save first time → verify "Set as Template" checkbox is enabled.

### BCIN-7687 — Save-as subset report throws instance ownership error
**Test Focus**: Create new subset report → save as → no "instance does not belong to this report/cube" error.

### BCIN-7685 — Cannot pass prompt answer in new editor
**Test Focus**: Open report with prompts in new editor → answer prompts → submit → report runs with correct prompt answers.

### BCIN-7680 — Target report not in running mode after link drill
**Test Focus**: Drill to linked target report → verify target opens in running mode.

### BCIN-7677 — Report still prompts when "do not prompt" is the save setting
**Test Focus**: Save report with prompt as "do not prompt" → reopen → confirm no prompt dialog shown.

### BCIN-7675 — 80% performance regression for blank report creation (26.04 vs 26.03)
**Test Focus**: Measure blank report creation time in 26.04 embedding editor; ensure improvement/parity vs 26.03 (target ≤ 5s for Platform Analytics Project).

### BCIN-7674 — Window title shows "newReportWithApplication" instead of localized text
**Test Focus**: Create blank report from Workstation new report editor → window title shows localized production-ready text, not internal key.

### BCIN-7673 — `\n` literal displayed in convert-to-cube/datamart confirmation dialog
**Test Focus**: Trigger convert-to-cube and convert-to-datamart → confirm no raw `\n` in dialog text.

### BCIN-7704 — View/Format menu categories show in native toolbar (should be removed)
**Test Focus**: New embedding editor toolbar → View and Format menu categories absent.

### BCIN-7669 — Save/override existing report throws null-reference error
**Test Focus**: Create report → save → attempt to save again (override existing) → no error.

### BCIN-7668 — Two loading indicators simultaneously
**Test Focus**: Create or edit report → only one loading indicator shown at a time.

### BCIN-7667 — Template-based creation: save goes to original template, not new report
**Test Focus**: Create report from template → save → new report file created in target folder (not overwriting template).

### BCIN-7806 — `newEmbeddingReportWithApplication` flash visible during report creation
**Test Focus**: Create report via `newEmbeddingReportWithApplication` → no brief flash/flicker of internal key text.

### BCIN-7804 — Share menu items disabled in new created report
**Test Focus**: Create new report → open Share menu → verify all applicable Share items are enabled.

### BCIN-7803 — Version check for cube report creation on older server
**Test Focus**: Connect to a server version < 26.04 → create report by cube → confirm version check does not block creation; appropriate fallback to classic editor.
