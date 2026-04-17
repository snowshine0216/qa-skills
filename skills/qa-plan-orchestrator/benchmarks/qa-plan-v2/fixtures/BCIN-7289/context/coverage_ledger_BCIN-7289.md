# Coverage Ledger — BCIN-7289

**Generated**: Phase 3 Coverage Mapping  
**Source artifacts**: `confluence_design_BCIN-7289.md`, `jira_issue_BCIN-7289.md`, `jira_related_issues_BCIN-7289.md`, `artifact_lookup_BCIN-7289.md`

---

## Feature Summary

- **Plain-language summary**: Embeds the Library Report Authoring page into the Workstation plugin via iFrame/Embedding SDK, replacing the legacy report editor in Workstation. The new editor activates when Web version ≥ 26.04 AND the Workstation preference is set to use the new editor; otherwise the classic editor is used.
- **Affected user type**: Workstation users who create or edit reports (analysts, power users, admins)
- **Business intent**: Eliminate maintenance duplication between Library and Workstation report editors; allow Library prompt enhancements to automatically take effect on Workstation; improve long-term dev efficiency

---

## Feature Classification

- **Type**: `user_facing`
- **Source**: Confluence design doc (§1.1.1), Jira BCIN-7289 description
- **EndToEnd requirement**: Yes — new embedding path must be validated end-to-end including create → edit → save → close

---

## Source Inventory

| Artifact | Source Family | Why It Matters | Confidence | Policy Tag |
|----------|--------------|----------------|------------|------------|
| `confluence_design_BCIN-7289.md` | confluence | Primary design: architecture, component changes, menu mapping, API surface, UI/behavior differences, testing areas | High | primary |
| `jira_issue_BCIN-7289.md` | jira | Feature context, status, priority, all 33 child defects | High | primary |
| `jira_related_issues_BCIN-7289.md` | jira | QA-relevance analysis for each child issue; 5 open To Do defects | High | primary |
| `artifact_lookup_BCIN-7289.md` | workflow | Artifact traceability index | High | context |

---

## Primary User Journeys

| Journey | Trigger / Entry | User Goal | Completion Signal |
|---------|----------------|-----------|-------------------|
| J1: Create blank report | File > New Report OR + icon | Create a new blank report | Report opens in new embedding editor window |
| J2: Create intelligent cube / subset report | File > New Intelligent Report OR Dataset > … | Create a new subset from an existing cube | Report opens in subset-mode editing |
| J3: Create report from template | File menu > New report from template | Start report from an existing template | Report opens pre-populated from template |
| J4: Create Python / FFSQL report | File menu > Python Query OR Free Form SQL | Author a Python or FFSQL query report | Query editor opens in correct mode |
| J5: Edit existing report | Double-click report OR context menu > Edit | Modify an existing report | Report opens in embedding editor in edit mode |
| J6: Save report | Menu Save / toolbar | Persist changes | User comments dialog shown; report saved |
| J7: Save As report | Menu Save As | Save report to a new name/location | Workstation Save As dialog shown; new copy created |
| J8: Close report editor | X button / Close Window | Discard or commit changes; close window | Confirm dialog if unsaved changes; instance deleted on close |
| J9: Convert to Intelligent Cube | Menu / action | Convert report to a cube object | Library-style confirm dialog; cube created |
| J10: Convert to Datamart | Menu / action | Convert report to a datamart | Library-style confirm dialog; datamart created |
| J11: Link drill | Drill action within report | Navigate to a linked/drilled report | Target report opens in same window |
| J12: Link to report/doc/dashboard | Link action | Open a linked object | Linked object opens in new editor window |
| J13: Fall back to classic editor (older server) | Connect to server < 26.04 OR preference = classic | Open report editor on legacy server | Classic editor loads; no embedding attempted |

---

## Entry Points

| Entry Point | Source Evidence |
|-------------|----------------|
| File > New Report | Confluence §2.2.3 (`new-report`), Jira BCIN-7674 |
| File > New Intelligent Report | Confluence §2.2.3 (`new-subset-report` with isSubset=true) |
| + icon in Workstation | Confluence §4 testing notes |
| Dataset panel > New Intelligent Report | Confluence §2.2.3 (cube info from selectedObject) |
| Dataset panel > New Report (Mdx cube) | Confluence §2.2.3 (MDX cube type check) |
| New report from Template | Confluence §2.2.3 (extra context), Jira BCIN-7667, BCIN-7730 |
| New Python Query report | Confluence §2.2.3, §2.2.3 special FFSQL/Python handling |
| New Free Form SQL report | Confluence §2.2.3 special FFSQL handling |
| Context menu > Edit Report | Confluence §4, Jira BCIN-7733 |
| Double-click report | Confluence §4, Jira BCIN-7733 |
| Workstation Main Menu > New Report variants | Confluence §4 testing notes |
| New Subset Report from dataset RMC | Confluence §2.2.2.3 (`createNewEmbeddingSubsetReportFromRMC`) |

---

## Core Capability Families

1. **Editor Selection** — Preference + version-gate logic selecting embedding vs. classic editor
2. **Report Creation** — All new report entry points and creation flows
3. **Report Editing** — Opening existing reports in embedding editor mode
4. **Save / Save As** — All save variations including template operations
5. **Close / Discard** — Window close behavior with unsaved-change detection
6. **Format/View Menu Removal** — Absence of Format/View categories in new embedding toolbar
7. **Convert to Cube / Datamart** — Conversion workflows with Library-style dialogs
8. **Link Drill & Report Linking** — Link drill and link-to-report operations
9. **Python / FFSQL Report Authoring** — Python query and Free Form SQL creation/editing
10. **Error Handling** — Mojo/editor errors vs. Library errors; session expiry
11. **i18n / Localization** — All new title strings and dialog button translations
12. **Privilege Enforcement** — Template and theme privilege gates
13. **Version Compatibility** — Graceful fallback on pre-26.04 servers
14. **Performance** — Report creation time; loading time regression
15. **Security / Origin Enforcement** — Embedding restricted to Workstation by origin check
16. **SDK / API Contract** — `ReportAuthoringService` public function parity and correctness

---

## Scenario Units

| ID | Capability Family | User-Visible Trigger | Required Visible Outcome | Section | Priority | Source Artifacts | Merge Policy |
|----|-------------------|---------------------|--------------------------|---------|----------|-----------------|-------------|
| S01 | Editor Selection | Enable new editor preference (Web ≥ 26.04) → open report | Embedding editor opens (not classic) | Functional | P0 | confluence §2.2.2.1, BCIN-7603 | must_stand_alone |
| S02 | Editor Selection | Disable new editor preference → open report | Classic editor opens | Functional | P0 | confluence §2.2.2.1 | must_stand_alone |
| S03 | Editor Selection | Connect to server < 26.04 with new editor preference | Falls back to classic editor; no embedding attempted | Compatibility | P0 | confluence §1.1.1, BCIN-7803 | must_stand_alone |
| S04 | Editor Selection | First registered editor fails → fallback behavior | Next registered editor loads seamlessly | Functional | P1 | BCIN-7603 | must_stand_alone |
| S05 | Report Creation | File > New Report → create blank report | New embedding editor window opens; window title is localized (not "newReportWithApplication") | Functional | P0 | confluence §2.2.3, BCIN-7674, BCIN-7806 | must_stand_alone |
| S06 | Report Creation | File > New Intelligent Report → create subset report | Report opens in subset mode; `isSubset=true`; cube id set | Functional | P0 | confluence §2.2.3, BCIN-7799 | must_stand_alone |
| S07 | Report Creation | Dataset > New Intelligent Report (cube selected) | Subset report form opens with cube info from selectedObject | Functional | P0 | confluence §2.2.3 | must_stand_alone |
| S08 | Report Creation | Dataset > New Report (Mdx cube selected) | Mdx-type subset report form opens | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S09 | Report Creation | New report from template (no prompt) | Report pre-populated from template; save creates new file (not overwriting template) | Functional | P0 | BCIN-7667, confluence §2.2.3 | must_stand_alone |
| S10 | Report Creation | New report from template + prompt (pause mode) | Prompt dialog appears before report opens | Functional | P0 | BCIN-7730 | must_stand_alone |
| S11 | Report Creation | New report from template + prompt → folder navigation in prompt | Elements load correctly after double-clicking folder | Functional | P1 | BCIN-7727 | must_stand_alone |
| S12 | Report Creation | New Python query report | Python query editor opens in correct mode | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S13 | Report Creation | New Free Form SQL report | FFSQL editor opens in correct mode | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S14 | Report Editing | Double-click existing report → edit | Report opens in editing mode; native top menu populated (not empty) | Functional | P0 | BCIN-7733 | must_stand_alone |
| S15 | Report Editing | Context menu > Edit Report | Report opens in embedding editor | Functional | P0 | confluence §4 | must_stand_alone |
| S16 | Report Editing | Replace report operation | No 400 error; report replaced successfully | Functional | P1 | BCIN-7724 | must_stand_alone |
| S17 | Save / Save As | Save report → user comments dialog | User comments dialog appears; save completes after comment | Functional | P0 | confluence §4 | must_stand_alone |
| S18 | Save / Save As | Save As report | Workstation Save As dialog appears; new copy created with correct name | Functional | P0 | confluence §4 | must_stand_alone |
| S19 | Save / Save As | Set as template (first-save) | "Set as Template" checkbox is enabled on first save | Functional | P1 | BCIN-7688 | must_stand_alone |
| S20 | Save / Save As | Set as template / Unset as template → user comments dialog | User comments dialog shown; template flag toggled | Functional | P1 | confluence §4 | must_stand_alone |
| S21 | Save / Save As | Save as theme (privilege required) | Privilege + feature flag respected | Functional | P1 | confluence §4 | must_stand_alone |
| S22 | Save / Save As | Save subset report as new file | No "instance does not belong to this report/cube" error | Functional | P0 | BCIN-7687 | must_stand_alone |
| S23 | Save / Save As | Override existing report on save | Override succeeds; no null-reference error | Functional | P1 | BCIN-7669 | must_stand_alone |
| S24 | Save / Save As | Save report with prompt as "do not prompt" | Reopening report does not prompt user | Functional | P1 | BCIN-7677 | must_stand_alone |
| S25 | Save / Save As | Save as report with prompt → discard current answer | After discarding, stale prompt answers not retained | Functional | P1 | BCIN-7707 | must_stand_alone |
| S26 | Save / Save As | Submit prompt answer in new editor | Prompt answer passes correctly; report runs | Functional | P0 | BCIN-7685 | must_stand_alone |
| S27 | Close / Discard | Close window with unsaved changes | Library-style confirm dialog appears once | Functional | P0 | confluence §4, BCIN-7708, BCIN-7709 | must_stand_alone |
| S28 | Close / Discard | Click X button multiple times rapidly | Only one confirm dialog opens (debounced) | Functional | P1 | BCIN-7709 | must_stand_alone |
| S29 | Close / Discard | Close window when prompt editor is open | Confirm-to-close dialog still shown | Functional | P1 | BCIN-7708 | must_stand_alone |
| S30 | Close / Discard | Close window after save → no unsaved changes | No confirm dialog shown (no spurious prompt) | Functional | P0 | BCIN-7691 | must_stand_alone |
| S31 | Close / Discard | Close → instance deleted | Report instance deleted from server after window closes | Functional | P0 | confluence §4 (`deleteDossierInstance`) | must_stand_alone |
| S32 | Format/View Menu Removal | Open new embedding editor | View menu and Format menu absent from native toolbar | Functional | P0 | BCIN-7704, confluence §2.2.2.3 | must_stand_alone |
| S33 | Format/View Menu Removal | Open classic editor | View menu and Format menu present | Regression | P0 | confluence §2.2.2.3 | must_stand_alone |
| S34 | Convert to Cube / Datamart | Convert report to Intelligent Cube | Library-style confirm dialog; no `\n` literal in text; cube created | Functional | P0 | BCIN-7673, confluence §4 | must_stand_alone |
| S35 | Convert to Cube / Datamart | Convert report to Datamart | Library-style confirm dialog; no `\n` literal in text; datamart created | Functional | P1 | BCIN-7673, confluence §4 | must_stand_alone |
| S36 | Convert to Cube / Datamart | Dismiss error after failed attribute removal due to view filter | Editor recovers; not stuck loading | Error | P1 | BCIN-7698 | must_stand_alone |
| S37 | Link Drill & Report Linking | Drill action within report | Opens in same window; confirm dialog for unsaved changes | Functional | P0 | confluence §2.2.3, BCIN-7680 | must_stand_alone |
| S38 | Link Drill & Report Linking | Drill to target report → target opens in running mode | Target report in running mode (not idle) | Functional | P0 | BCIN-7680 | must_stand_alone |
| S39 | Link Drill & Report Linking | Save drilled report | Drilled report can be saved (classic editor bug fix) | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S40 | Link Drill & Report Linking | Link to report / document / dashboard | Linked object opens in new editor window | Functional | P1 | confluence §4 | must_stand_alone |
| S41 | Python / FFSQL Report Authoring | Open Python query report in new editor | Python query editor opens; editing works | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S42 | Python / FFSQL Report Authoring | Open FFSQL report in new editor | FFSQL editor opens; existing FFSQL editable | Functional | P1 | confluence §2.2.3 | must_stand_alone |
| S43 | Python / FFSQL Report Authoring | Open report in Python / SQL editor from menu | Correct editor selected and launched | Functional | P1 | confluence §4 | must_stand_alone |
| S44 | Error Handling | Report editor (Mojo) catches an error → user clicks OK | Error dialog dismissed; editor continues (same behavior as before) | Error | P0 | confluence §4 | must_stand_alone |
| S45 | Error Handling | Library catches an error → user clicks OK | Editor window closes | Error | P0 | confluence §4 | must_stand_alone |
| S46 | Error Handling | Session expires in new report editor | Meaningful error message shown (not "unknown error"); dismiss does not cause infinite loading | Error | P0 | BCIN-7693 | must_stand_alone |
| S47 | Error Handling | Resume Data Retrieval after adding attribute to Airline Dataset cube | Loading indicator resolves; data retrieves successfully | Error | P0 | BCIN-7799 | must_stand_alone |
| S48 | Error Handling | Copy SQL button tooltip | Tooltip visible on hover over Copy SQL button | Functional | P2 | BCIN-7695 | may_merge_with_same_outcome |
| S49 | i18n / Localization | Window title: New Intelligent Cube Report (all non-English locales) | Localized title displayed (not raw key "newReportWithApplication") | Functional | P1 | BCIN-7722, BCIN-7674, confluence §4 | must_stand_alone |
| S50 | i18n / Localization | Window title: Blank Report (all non-English locales) | Localized title | Functional | P1 | BCIN-7722 | must_stand_alone |
| S51 | i18n / Localization | Window title: Report Builder (all non-English locales) | Localized title | Functional | P1 | BCIN-7722 | must_stand_alone |
| S52 | i18n / Localization | Object Browser attribute/metric labels in Chinese locale | Labels translated correctly in zh-CN | Functional | P1 | BCIN-7721 | must_stand_alone |
| S53 | i18n / Localization | Confirm/Cancel buttons in convert-to-cube/datamart dialog (non-English) | Buttons translated | Functional | P1 | BCIN-7720 | must_stand_alone |
| S54 | i18n / Localization | Window title updated after saving report | Title changes to saved report name post-save | Functional | P1 | BCIN-7719 | must_stand_alone |
| S55 | Privilege Enforcement | Set as template (user without privilege) | Option disabled or appropriate error shown | Functional | P1 | confluence §4 | must_stand_alone |
| S56 | Privilege Enforcement | Save as theme (user with/without privilege) | Privilege gate enforced | Functional | P1 | confluence §4 | must_stand_alone |
| S57 | Version Compatibility | Connect to server < 26.04; attempt to create report via embedding | Falls back to classic editor; no error thrown | Compatibility | P0 | confluence §2.2.2.1, BCIN-7803 | must_stand_alone |
| S58 | Version Compatibility | Two editions simultaneously: old server (classic) + new server (embedding) | Each session uses correct editor; no menu duplication | Compatibility | P1 | confluence §2.2.2.3 | must_stand_alone |
| S59 | Performance | Create blank report (Platform Analytics Project) | Creation time ≤ ~5s (parity with 26.03 baseline) | Performance | P1 | BCIN-7675 | must_stand_alone |
| S60 | Performance | Loading indicator — single indicator during create/edit | Only one loading indicator shown at any time | Performance | P2 | BCIN-7668 | must_stand_alone |
| S61 | Security / Origin Enforcement | Call `EmbedPageManager` embedding API from non-Workstation origin | Error thrown; embedding blocked | Security | P1 | confluence §2.2.1 | must_stand_alone |
| S62 | SDK / API Contract | `deleteDossierInstance` after closing editor | Report instance deleted from server | Functional | P0 | confluence §2.2.1.1 | must_stand_alone |
| S63 | SDK / API Contract | `setWindowTitle` via SDK | Window title updates in real time | Functional | P2 | confluence §2.2.2.2 | may_merge_with_same_outcome |
| S64 | SDK / API Contract | `getUserComments` SDK call from Library | User comments dialog opens in Workstation context | Functional | P1 | confluence §2.2.4.2.1 | must_stand_alone |
| S65 | SDK / API Contract | `closeWindow` SDK call from Library | Window closes; report instance deleted | Functional | P0 | confluence §2.2.4.2.2 | must_stand_alone |
| S66 | SDK / API Contract | `openObjectProperties` SDK call | Object properties dialog opens in Workstation style | Functional | P1 | confluence §2.2.2.2 | must_stand_alone |
| S67 | SDK / API Contract | `openSaveAsDialog` SDK call | Workstation Save As dialog opens | Functional | P1 | confluence §2.2.2.2 | must_stand_alone |
| S68 | SDK / API Contract | `openObjectEditor` SDK call | Object editor opens | Functional | P1 | confluence §2.2.2.2 | must_stand_alone |

---

## Error / Recovery Behaviors

| Trigger | Recovery Expectation | Evidence | Status |
|---------|---------------------|---------|--------|
| Mojo/report-editor catches error | OK → dismiss dialog → editor continues (no close) | confluence §4 | In scope |
| Library (non-Mojo) catches error | OK → editor window closes | confluence §4 | In scope |
| Session expiry during editing | Meaningful error message; dismiss does NOT cause infinite loading | BCIN-7693 | Fixed (Done) — regression must verify |
| Resume Data Retrieval with attribute addition | Loading indicator resolves; not stuck forever | BCIN-7799 | Open / To Do |
| Attribute removal blocked by view filter | Error dismissed; editor recovers (not stuck loading) | BCIN-7698 | Fixed (Done) — regression must verify |
| Replace report (400 error) | Request succeeds; no 400 on replace | BCIN-7724 | Fixed (Done) — regression must verify |
| Save override (null reference) | Save succeeds; no JS error | BCIN-7669 | Fixed (Done) — regression must verify |
| Subset report save-as (instance error) | Save-as succeeds | BCIN-7687 | Fixed (Done) — regression must verify |
| `closeWindow` called from Plugin (dossier-sdk bundle) | Report state re-connected; close executes correctly | confluence §2.2.4.2.2, technical note | In scope |

---

## Known Risks / Regressions

| Risk Source | Risk Summary | Coverage Implication |
|------------|-------------|---------------------|
| BCIN-7675 | 80% performance regression for blank report creation (9s vs 5s in 26.03) | Must measure creation time; performance test required |
| BCIN-7799 | Loading indicator loops on Resume Data Retrieval (open To Do) | Blocking regression; mark as high priority in QA plan |
| BCIN-7709 | Multiple confirm dialogs on rapid X clicks (open To Do) | UX regression; debounce / guard required |
| BCIN-7722, BCIN-7721 | i18n translations missing (open To Do) | All new strings must be tested in localized builds before ship |
| Dual-bundle load (performance) | Both classic and embedding bundles loaded always | Document; verify no significant load time regression on first open |
| `closeWindow` state isolation | Plugin's `closeWindow` runs in `dossier-sdk` bundle; report state empty | Must cache and re-connect store/proxy; risky if not fully tested |
| Classic editor regression | Two-window registration approach could break classic editor menu items | Explicit regression sweep on classic editor path required |
| Merge: `onWorkstationDossierAuthoringClosed` event | Reuses dossier event registration; side effects for dossier plugin possible | Verify dossier plugin behavior not affected when report editor is open |

---

## Permissions / Auth / Data Constraints

| Role | Auth Flows | Restrictions |
|------|------------|-------------|
| Analysts (no template privilege) | Standard user session | Set as template, save as theme disabled |
| Power users / admins (template privilege) | Standard user session | Full access to template/theme operations |
| Any user (expired session) | Session auth required | Must see meaningful error; no silent failure |
| External origin callers | Embedding SDK enforces origin check | Embedding blocked; error thrown for non-Workstation origins |

---

## Environment / Platform Constraints

| Platform / Environment | Support Rule |
|----------------------|-------------|
| Web version ≥ 26.04 | New embedding editor when preference enabled |
| Web version < 26.04 | Fallback to classic editor regardless of preference |
| MCE, MEP, MCG, CMC, MCP, Tanzu | All In Scope; Enabled by default |
| Chinese locale (zh-CN) | Object Browser translations required (BCIN-7721) |
| All non-English locales | Window title and dialog button translations required |

---

## Setup / Fixtures Needed

| Test Data / Account | Role | Prerequisite Environment |
|--------------------|------|--------------------------|
| Reports with prompts | Analyst | Workstation + Library web ≥ 26.04 |
| Airline Dataset cube | Analyst | Workstation connected to data source |
| MDX cube | Analyst | Workstation with Mdx data source |
| Report with view-filter-linked attribute | Any | Pre-configured report |
| Report templates | Admin | Template objects created in MicroStrategy |
| Expired session fixture | Any | Environment with configurable session timeout |
| Pre-26.04 server environment | Any | Legacy server or version-pinned environment |
| Chinese locale Workstation | Any | Language = zh-CN |

---

## Mandatory Coverage Candidates

| ID | Capability / Journey | Coverage Type | Source Artifacts |
|----|---------------------|--------------|-----------------|
| C01 | Preference toggle + version gate (enable/disable embedding editor) | Functional | confluence §2.2.2.1, BCIN-7603 |
| C02 | Fallback to classic on pre-26.04 server | Compatibility | confluence §2.2.2.1, BCIN-7803 |
| C03 | All new report creation entry points (blank, subset, template, Mdx, Python, FFSQL) | Functional | confluence §2.2.3 |
| C04 | Edit report (double-click, context menu) | Functional | BCIN-7733, confluence §4 |
| C05 | Save (user comments dialog), Save As (Workstation dialog) | Functional | confluence §4 |
| C06 | Set/unset template; save as theme (privilege gate) | Functional | confluence §4, BCIN-7688 |
| C07 | Close with unsaved changes (single confirm dialog, debounce) | Functional | BCIN-7709, BCIN-7708, BCIN-7691 |
| C08 | Instance deletion on close (`deleteDossierInstance`) | Functional | confluence §2.2.1.1, §4 |
| C09 | View/Format menu absent in new editor | Functional | BCIN-7704, confluence §2.2.2.3 |
| C10 | Convert to cube / datamart (Library-style dialog, no `\n`) | Functional | BCIN-7673, confluence §4 |
| C11 | Link drill (same window, running mode) | Functional | BCIN-7680, confluence §2.2.3 |
| C12 | Link to report/doc/dashboard | Functional | confluence §4 |
| C13 | Python / FFSQL authoring | Functional | confluence §2.2.3 |
| C14 | Mojo errors (dismiss → continue) vs Library errors (dismiss → close) | Error | confluence §4 |
| C15 | Session expiry (meaningful error, no infinite loading) | Error | BCIN-7693 |
| C16 | Resume Data Retrieval loading regression (OPEN DEFECT) | Error | BCIN-7799 |
| C17 | i18n: all new window titles and dialog labels in all locales | Functional | BCIN-7722, BCIN-7721, BCIN-7720, BCIN-7674 |
| C18 | Prompt answer submission in new editor | Functional | BCIN-7685 |
| C19 | Prompt + pause mode with template | Functional | BCIN-7730 |
| C20 | Prompt answer discard after save-as | Functional | BCIN-7707 |
| C21 | Performance: blank report creation time ≤ 26.03 baseline | Performance | BCIN-7675 |
| C22 | Origin-check security enforcement | Security | confluence §2.2.1 |
| C23 | SDK API contract: `getUserComments`, `closeWindow`, `openSaveAsDialog`, `openObjectProperties`, `openObjectEditor`, `setWindowTitle` | Functional | confluence §2.2.2.2, §2.2.4.2 |
| C24 | Classic editor regression sweep (menu items, existing flows) | Regression | confluence §2.2.2.3 |
| C25 | Dual-bundle performance (first open time acceptable) | Performance | confluence §2.2.2.3 technical note |
| C26 | Subset report save-as no instance error | Functional | BCIN-7687 |
| C27 | Override-existing-report save (no null error) | Functional | BCIN-7669 |
| C28 | Window title accuracy and localization after save | Functional | BCIN-7719, BCIN-7674 |
| C29 | Share menu items enabled on new report | Functional | BCIN-7804 |
| C30 | Two simultaneous server connections (one old, one new) — correct editor isolation | Compatibility | confluence §2.2.2.3 |
