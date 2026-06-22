---
title: "Prompt Element Import, Web SDK Prompt Model, Hierarchy & Tree-View Element Browsing, Cross-Page Copy, Modern Grid Row Sets, and Open/Edit in New Tab"
type: domain
tags: [prompt, report, dashboard, library, authoring, import, attribute-editor, view-filter, report-filter, navigation, selector, regression, i18n, accessibility, performance, security, element-import, qualification, web-sdk, api, reference, resolution, token, workstation, save, export, consumption, bi-web]
source: qa-plan-orchestrator/BCED-4945
source_files: []
source_history: [qa-plan-orchestrator/BCED-4945, qa-plan-orchestrator/BCIN-8099]
created_at: 2026-04-10T14:30:00Z
updated_at: 2026-06-22T06:07:32.965Z
status: reviewed
---





# Prompt Element Import, Web SDK Prompt Model, Hierarchy & Tree-View Element Browsing, Cross-Page Copy, Modern Grid Row Sets, and Open/Edit in New Tab

This article covers MicroStrategy prompt and element-handling capabilities across both the authoring UI and the Web SDK, plus element browsing in user hierarchies (flat data explorer and the new report-editor tree view), the Modern Grid Row Sets authoring surface, and Library Home multi-object Open/Edit in New Tab. First, the Web SDK prompt model: the five `EnumWebPromptType` types, the `WebPrompt` base interface and its per-type sub-interfaces, the programmatic answer patterns (per-prompt, all-at-once, by-PIN, via XML, chained), the runtime resolution lifecycle, and `{&PromptN&}` token behaviour that drives Library dashboards. Second, prompt element import (BCED-4945): only 2 of 6 authoring prompt types support "Allow element import" (Attribute Qualification and Hierarchy Qualification), enabled via a checkbox on the Qualification tab, with import-enabled prompts surfacing an "Import file..." button and an import progress indicator that polls via a REST API endpoint. Third, the BCIN-7624 feature for browsing attribute elements inside a User Hierarchy: a flat single-click-drill data explorer in the BI Web filter qualification panel that supports incremental scroll fetch, multi-select with cross-fetch persistence, drag-and-drop and right-click add-to-filter (edit mode only), live search, and drill-down that stops at leaf nodes and locked attributes. Fourth, BCIN-8099 (26.07) extends BCIN-7624 by adding a true hierarchical tree view to the Library Report Editor object browser (the Data Explorer), a caret-expand chain reaching parity with legacy Strategy Web (BI Web), with a tree/list display-format toggle and an explicit MDX-cube-editor exclusion. Fifth, BCED-4819 cross-page Copy Selector / Copy Group: Library Web authoring support for copying a Selector or Group container across pages and chapters from three distinct menu entry points, preserving targets, child vizzes, formatting, and selector-to-target wiring. Sixth, Modern Grid Row Sets (BCIN-3830): a multi-row-set authoring surface hosted exclusively in the Outline Compact display mode, where each row set behaves as an independent sub-grid sharing only a vertical column stack, mutually exclusive with the older advanced column-side controls, exposed via a two-tier Format Panel scope selector, with downstream impacts on the iOS client and the Excel/Google Sheets plugins. Seventh, Open and Edit in New Tab (BCIN-8039): "Open in New Tab" / "Edit in New Tab" context menu entries on Library Home for multi-selected dashboards, reports, and documents, scoped to the first-party Library Home surface only, capped at MAX_TABS=10, enabling simultaneous multi-object viewing/editing and parallel report execution. The combined QA coverage spans the 6-prompt-type matrix, 96 scenarios across 10 canonical layers for hierarchy browsing, ~58 scenarios across 13 canonical sections for the report-editor tree view, an entry-point/layout/wiring matrix for cross-page copy, the row-set host-mode/mutex/scope/payload scenarios, and the 49-scenario Open/Edit-in-New-Tab plan; tracked defects include BCIN-8247, BCIN-8241, and BCIN-8235 as analog gate regression watches.

## Key Facts

### Web SDK prompt model (strategy-test/prompt-reference)

- **Five prompt types** (`EnumWebPromptType`): Constant (`WebConstantPrompt`, String), Elements (`WebElementsPrompt`, attribute elements), Expression (`WebExpressionPrompt`, filter expression), Objects (`WebObjectsPrompt`, object picker → `WebFolder`), Dimty (`WebDimtyPrompt`, dimensionality). `WebPromptTypeUnsupported` → skip.
- **Cast by type**: all types extend `WebPrompt` (which extends `WebObjectInfo`); use `getPromptType()` to pick the sub-interface.
- **Answer all prompts in ONE round-trip**: prefer `WebPrompts.answerPrompts()` over per-prompt `WebPrompt.answerPrompt()` — individual submits risk synchronisation failures on multi-prompt reports.
- **XML pre-answer path**: `prompts.populateAnswers(xml)` → `validate()` → `answerPrompts()`; capture a user's answers with `getShortAnswerXML()` (plain) / `getShortAnswerXML(true)` (URL-encoded), store, replay later.
- **Closed/Cancel state machine** governs whether a call is made to Intelligence Server (Closed=true → no call; Closed=false → sends answer or cancellation).
- **Chained prompts are async** — poll `pollStatus()` until `DssXmlStatusPromptXML` before answering the next set.
- **Document/dashboard resolution pre-answers child report prompts** — answering once at dashboard level resolves `{&PromptN&}` across all panels.
- **`{&PromptN&}` tokens are 1-based positional references** that resolve to the text of the user's answer; an unanswered prompt or N beyond the count leaves the raw `{&PromptN&}` placeholder (a test failure; verified BCFR-3695: all tokens must resolve).

#### Prompt types — EnumWebPromptType

| Enum Value | Interface | Answer Type | Description |
|---|---|---|---|
| `WebPromptTypeConstant` | `WebConstantPrompt` | `String` | User enters a text, date, number, or boolean value |
| `WebPromptTypeElements` | `WebElementsPrompt` | `WebElements` | User picks one or more attribute elements (e.g. regions, years) |
| `WebPromptTypeExpression` | `WebExpressionPrompt` | `WebExpression` | User constructs a filter expression (attribute qual, metric qual, hierarchy qual) |
| `WebPromptTypeObjects` | `WebObjectsPrompt` | `WebFolder` | User picks one or more MicroStrategy objects (attributes, metrics, reports, filters) |
| `WebPromptTypeDimty` | `WebDimtyPrompt` | `WebDimty` | User specifies dimensionality |
| `WebPromptTypeUnsupported` | None | None | Unsupported — skip |

#### WebPrompt (base interface)

All prompt types extend `WebPrompt` (which itself extends `WebObjectInfo`). Cast to the specific sub-interface using `getPromptType()`.

- **Properties**: `PromptType` (→ `EnumWebPromptType`), `CurrentAnswer`, `DefaultAnswer`, `PreviousAnswer`, `hasOriginalAnswer`, `hasDefaultAnswer`, `hasPreviousAnswer`, `Closed`, `Cancel`, `Minimum`, `Maximum`, `PIN` (position assigned by Intelligence Server).
- **Methods**: `getAnswer()`, `getDefaultAnswer()`, `getPreviousAnswer()`, `setAnswer(value)` (copies the object except for constant prompts), `getAnswerXML()`, `getShortAnswerXML()`, `getShortAnswerXML(true)` (URL-encoded), `populateAnswer(xml)`, `validate()`, `answerPrompt()` (submits this prompt individually).

Closed / Cancel state machine:

| Closed | Cancel | Behaviour |
|---|---|---|
| `false` | `false` | Sends answer (or empty) to Intelligence Server; marks closed on success |
| `false` | `true` | Requests cancellation; marks closed on success |
| `true` | — | No call made to Intelligence Server |

#### WebConstantPrompt

Simple prompt accepting basic data types as strings. `DataType` = `EnumDSSXMLDataType`.

| Prompt sub-type | DataType constant |
|---|---|
| String | `DSSXmlDataTypeChar` |
| Boolean | `DSSXmlDataTypeBool` |
| Long / Integer | `DSSXmlDataTypeLong` |
| Double / Decimal | `DSSXmlDataTypeDouble` |
| Date | `DSSXmlDataTypeDate` |

`setAnswer` stores the answer as the text value of an XML node, validates it is convertible to the declared `DataType`, and checks `Minimum`/`Maximum` range when set.

#### WebElementsPrompt

User picks attribute elements from a designer-defined source attribute. Properties: `Origin` (read-only source attribute), `FilterRestriction` (narrows the visible element list; user-modifiable), `blockBegin`, `blockCount` (paging window into the element source). Designer may supply suggested answers; otherwise users retrieve elements from the source directly.

#### WebExpressionPrompt

User constructs a filter expression. Properties: `Origin` (`WebSearch` | `WebFolder` | `WebAttribute` | `WebDimension` | `WebMetric` — objects available for building the expression), `DefaultForm` (optional; only when Origin is a single `WebAttribute`).

- Expression sub-types (`EnumDSSXMLExpressionType`): `DSSXmlFilterSingleMetricQual` (metric qual), `DSSXmlFilterAttributeIDQual` (attribute ID qual), `DSSXmlFilterAttributeDESCQual` (attribute description qual), `DSSXmlFilterAllAttributeQual` (all-attribute qual).
- **Default Origin**: if absent, defaults to a search returning all dimensions/folders under Data Explorer ("all hierarchies").

#### WebObjectsPrompt

User picks one or more MicroStrategy objects (attributes, metrics, reports, filters, etc.). Answer type is `WebFolder` — a collection of `WebObjectInfo` items.

#### WebPrompts (collection interface)

| Method | Description |
|---|---|
| `findPromptByPIN(int pin)` | Looks up a specific prompt by its PIN value |
| `answerPrompts()` | **Preferred** — submits all prompt answers simultaneously |
| `populateAnswers(xml)` | Populates all prompt answers from an XML string |
| `validate()` | Validates all answers |

> Use `answerPrompts()` not `answerPrompt()` for multi-prompt reports — per-prompt submits risk synchronisation failures when not all prompts are answered in the same round-trip.

#### Programmatic answer patterns (Web SDK)

Standard flow — answer all prompts:

```java
// 1. Get factory
WebObjectsFactory factory = WebObjectsFactory.getInstance();
WebReportSource reportSource = factory.getReportSource();

// 2. Get report instance
WebReportInstance reportInstance = reportSource.getInstance(messageID, stateID);
WebPrompts prompts = reportInstance.getPrompts();

// 3. Iterate and answer each prompt
for (int i = 0; i < prompts.size(); i++) {
    WebPrompt prompt = prompts.get(i);
    switch (prompt.getPromptType()) {
        case EnumWebPromptType.WebPromptTypeConstant:
            WebConstantPrompt cp = (WebConstantPrompt) prompt;
            cp.setAnswer("2024");
            break;
        case EnumWebPromptType.WebPromptTypeObjects:
            WebObjectsPrompt op = (WebObjectsPrompt) prompt;
            WebObjectInfo obj = factory.getObjectSource().getObject(objectID, objectType);
            op.getAnswer().add(obj);
            op.validate();
            break;
        // handle other types as needed
    }
}

// 4. Submit ALL answers at once
prompts.answerPrompts();
```

Answer via XML (all prompt types — URL / pre-answer pattern):

```java
prompts.populateAnswers(answerXml);
prompts.validate();
prompts.answerPrompts();
```

Answering a specific prompt by PIN:

```java
WebPrompt prompt = reportInstance.getPrompts().findPromptByPIN(pin);
prompt.populateAnswer(promptAnswerXml);

if (prompt.getPromptType() == EnumWebPromptType.WebPromptTypeObjects) {
    WebObjectsPrompt objPrompt = (WebObjectsPrompt) prompt;
    WebObjectInfo object = factory.getObjectSource().getObject(objectID, objectType);
    objPrompt.getAnswer().add(object);
    objPrompt.validate();
    objPrompt.answerPrompt();
}
```

Chained / embedded prompts — after submitting, execution is asynchronous; poll for completion:

```java
while (reportInstance.pollStatus() != DssXmlStatusPromptXML) {
    Thread.sleep(500);
}
// Then answer the next set of prompts
```

#### Capturing user-supplied answers at runtime

To capture what a user answered (e.g. to replay on another report):

```java
ReportBean rb = (ReportBean) pageComponent;
if (rb.getObjectID().equals(reportID) && rb.getStatus() == WebBeanRequestSuccessful) {
    WebPrompts prompts = rb.getReportInstance().getPrompts();
    for (int i = 0; i < prompts.size(); i++) prompts.get(i).setClosed(false);   // open to read
    String answerXml        = prompts.getShortAnswerXML();       // plain XML
    String answerXmlEncoded = prompts.getShortAnswerXML(true);   // URL-encoded
    for (int i = 0; i < prompts.size(); i++) prompts.get(i).setClosed(true);    // restore
}
```

The resulting XML can be stored and passed to `populateAnswers()` on a future execution.

#### Prompt lifecycle (runtime)

```
1. Report/dashboard execution starts
2. ResolutionServer.Resolve() → identifies all unanswered prompts → populates Resolution
3. Prompts presented to user (or pre-answered programmatically)
4. ResolutionServer.Resolve() again — repeat if answers introduced new prompts
5. All prompts closed → ResolutionServer.Apply() → resolved object passed to engine
6. Engine executes with no unanswered prompts
```

Documents/dashboards: the document-level Resolution pre-answers all child report prompts before each report runs — which is why answering a prompt once at the dashboard level resolves `{&PromptN&}` tokens across all panels.

#### {&PromptN&} token behaviour (Library dashboards)

- `{&Prompt1&}`…`{&PromptN&}` are positional references — N is the 1-based index of the prompt in the dashboard's prompt sequence.
- Tokens resolve to the text of the user's answer after the dashboard's prompts are answered.
- Resolution happens at the document/dashboard level — child reports receive pre-answered prompts.
- An unanswered prompt, or N beyond the prompt count, leaves the raw `{&PromptN&}` placeholder.
- Verified (BCFR-3695): all five tokens must resolve to their respective answers; any unresolved placeholder is a test failure.

#### Testing checklist for prompted objects

- [ ] Prompt dialog appears when opening the report/dashboard
- [ ] Each prompt shows the correct title and type
- [ ] Default answers (if configured) are pre-filled
- [ ] Answering all prompts and running resolves all `{&PromptN&}` tokens in content
- [ ] No unresolved `{&PromptN&}` placeholders remain after execution
- [ ] Re-running with different answers produces different resolved content
- [ ] Cancelling a prompt returns to the prompt dialog (or cancels execution)

### Prompt type support for element import (BCED-4945)

- **Attribute Qualification prompt**: supports "Allow element import" checkbox on the Qualification tab.
- **Hierarchy Qualification prompt**: supports "Allow element import" checkbox on the Qualification tab.
- **Metric Qualification prompt**: has a Qualification tab but does NOT have the import checkbox.
- **Element List prompt**: no Qualification tab at all.
- **Value Prompt** (Expression Constant): no Qualification tab at all.
- **Object Prompt**: no Qualification tab at all.
- Only 2 of the 6 authoring prompt types support "Allow element import" (Attribute Qualification and Hierarchy Qualification).
- **Access mechanism**: import capability is enabled via a checkbox on the Qualification tab, which is present only in the two supported types.
- **UI pattern**: import-enabled prompts display an "Import file..." button in their respective qualification dialogs.
- **Multi-section support**: Attribute Qualification prompts with predefined attribute lists enable import across all qualification sections.
- The import progress indicator uses a REST API polling mechanism.
- Import state interacts with save behavior (see related articles).
- **Test environment**: BiWeb instance at `tec-l-1183620.labs.microstrategy.com` using the MicroStrategy Tutorial project.
- **Created test objects**: 4 import-enabled prompts saved to Shared Reports > BCED-4945 for QA validation (single-attribute qualifications such as Category and Subcategory, hierarchy qualifications, and a multi-section attribute qualification with 5 attributes).

### Hierarchy element browsing — flat data explorer (BCIN-7624)

- **Tree view & object path display**: the panel renders a hierarchical tree; the current drill path is always shown to orient the user within the hierarchy.
- **Entry constraint — leaf & locked stop drill-down**: navigating to a leaf node or a locked attribute terminates further drill; the UI must clearly indicate the stop condition.
- **Search**: live incremental search returns results as the user types.
- **Incremental fetch on scroll**: elements beyond 100 are loaded lazily on scroll; fetch must complete in <2 s; multi-select state must survive across incremental loads (BCIN-8241 regression watch).
- **Drag-and-drop is edit-mode only**: DnD to the filter qualification panel is blocked in view mode; right-click "Add to Filter" is the alternative path.
- **Filter append logic**: when the same attribute already exists at root level in the filter, added elements are appended rather than creating a duplicate filter entry.
- **26.06 limitation (closed by BCIN-8099)**: the 26.06 data explorer was a flat, single-click-drill, view-replace surface — it had no true hierarchical tree. BCIN-8099 is the explicit follow-up that adds the tree.

### Report-editor object-browser tree view / Data Explorer (BCIN-8099)

- **Scope**: BCIN-8099 (26.07, target release; SPLIT FROM BCIN-7624) adds a **true hierarchical tree view** to the Library Report Editor object browser (the Data Explorer), reaching parity with the legacy Strategy Web (BI Web) report-editor object-browser tree. Customer driver: ResMed (Cognos → Library migration). QA owner: Xue Yin.
- **Tree/list display-format toggle**: the ALL OBJECTS panel header carries a toggle that switches the object browser between a flat **list** view (shows an "N Objects" count line) and a **tree** view (caret-expand, no count). In legacy BI Web this is the `changeFormat` icon (`mstrIcon-btnChangeDisplayFormatTree` ⇄ `List`, event `evt=83005`), beside the Up-One-Level (`upFolder`) button.
- **Data Explorer is the tree entry point**: clicking the Data Explorer node fires an **async fetch with an inline loading spinner**, then renders the user hierarchies (Tutorial: Customer / Geography / Products / Time) as child tree nodes.
- **Drill chain (caret-expand, inline)**: `Data Explorer → hierarchy → attribute → element → child attribute → …` — each node expands in place via its caret (e.g. `Products → Category → Books (element) → Subcategory (child attribute)`). This replaces the 26.06 single-click view-replace navigation.
- **Object path / breadcrumb** is displayed in the object browser to orient the user within the hierarchy.
- **Incremental fetch on scroll**: element batches (>100) load lazily within each expanded node; multi-select state must survive incremental fetch within AND across multiple simultaneously-expanded nodes.
- **Element search** at each browse level with live/server-side results, clear-to-restore, and cascading-filter preservation.
- **Add-to-filter, two paths**: right-click → "Add to Filter" context menu, OR drag-and-drop onto the Report Filter; single or multi-select (Ctrl/Shift-click). Same-attribute additions **merge into the existing predicate** instead of creating a new filter.
- **MDX boundary (required negative test)**: the tree view, the display-format toggle, and the Data Explorer node must **NOT appear in the MDX-cube report editor** — its left panel exposes only `Report Objects: MDX Cube / Notes / Related Reports` (no All Objects tab, no `changeFormat`), and the filter header reads **"Intelligent Cube Filter"**. Confirmed live: `document.getElementById('changeFormat') === null` for MDX reports.
- **Drop-target restriction**: the Report Filter is the only valid drop target; drag-to-grid/canvas, page-by, and view-filter remain out of scope unless BCIN-8099 widens them (confirm against AC).
- **Editor opens data-retrieval-paused**: grid / page-by show "Add … attributes and/or … metrics" placeholders.
- **Guards / stop conditions**: System-Hierarchy browse guard (no attribute-tree behavior), non-hierarchy-path attribute click guard, and leaf-node / locked-attribute drill stops.

### Cross-page Copy Selector / Copy Group (BCED-4819)

- BCED-4819 (Wells Fargo, target release 26.07) extends Library Web's single-selector / single-group copy to copy a Selector or Group across pages and chapters.
- Two distinct surfaces in scope: **Copy Selector** (single selector control) and **Copy Group** (a group container plus all nested vizzes/selectors); both must work cross-page, cross-chapter, and within the same page.
- **Three entry points must each surface the command and stay in sync**: (1) canvas right-click context menu on the selector/group, (2) the group header kebab/overflow menu, (3) the Layers panel right-click context menu. Regression must cover all three because they are wired through separate menu builders.
- **Layout matrix**: free-form and responsive layouts differ for sizing/anchoring on paste — verify both. Paste into a layout type different from the source (free-form ↔ responsive) is an explicit edge case.
- **Selector targeting on paste**: a copied Selector retains its target list by object ID; if the target viz exists on the destination page the wiring is restored, otherwise the selector pastes "unwired" and must surface a no-targets state without errors.
- **Group copy preserves** child z-order, relative positions, formatting, and per-child target wiring; nested groups inside the copied group are supported.
- **Clipboard scope**: copy/paste works within the same dossier across pages and chapters. Cross-dossier copy is out of scope for 26.07 but must degrade gracefully (no crash).
- **Undo/redo**: must restore both the paste insertion and any selector re-wiring as a single user-visible step.
- **Permissions**: copy is allowed wherever edit/author is allowed on the dossier; consumer-only sessions must not see the command.
- **Performance guard**: copying a Group with many nested vizzes (10+) must not block the UI thread; paste completes within the standard authoring action budget.
- **Regression surfaces (shared menu plumbing)**: existing single-selector copy, existing single-viz copy, group resize/anchor logic, and Layers panel selection state must all be re-verified.
- **Out of scope for 26.07**: Document (Dossier classic) mode, Library Mobile, cross-dossier paste, and copying Panel Stacks as a whole. The feature is authoring-only (Library Web consumption + Workstation/Dossier editor).

### Modern Grid Row Sets (BCIN-3830)

- **Host mode is Outline Compact only.** Modern Grid row sets cannot be authored or rendered in any other Modern Grid display mode; switching display mode hides/disables the row-set affordances. Other display modes (Standard/Outline) ignore row-set definitions in the document model.
- **Mutex with advanced column controls.** Row sets and the following column-side features are mutually exclusive on the same grid: column sets, action buttons, and microcharts. Authoring entry points for those features are disabled when row sets exist (and vice versa); the UI surfaces an explicit "not available when row sets are configured" affordance.
- **Format Panel uses a two-tier scope selector.** The Format Panel exposes a Top Section / Bottom Section selector at the top tier; the lower tier then targets the individual row set within the chosen section. All format changes are scoped to the active selection — they do NOT propagate to peer row sets.
- **Per-row-set independence.** Each row set owns its own: dataset binding, filter set, manipulations (sort/limit/drill), formatting (banding, fonts, conditional formatting), and header visibility toggle. There is no implicit inheritance between row sets, even when they share columns.
- **Shared columns must stack vertically.** The only structural sharing between row sets is the column layout: row sets stack vertically and share the column axis. Horizontal/side-by-side row sets are not supported, and column widths are governed by the host grid rather than per-row-set.
- **iOS handling: disabled with message.** The iOS client does not render row-set grids. When a dossier containing row sets is opened on iOS, the visualization is replaced with a localized disabled-state message rather than partial-rendering or silently dropping row sets.
- **Excel and Google Sheets plugins consume an extended payload.** The row-set response payload is a new shape; both the Excel add-in and the Google Sheets plugin were updated to parse multi-row-set responses and emit them as separate ranges/sheets. Older plugin builds will not interpret the new payload correctly — plugin version compatibility must be checked.
- **Save semantics are per-row-set atomic.** Each row set's dirty state is tracked independently but persisted in a single atomic save of the host dossier; partial save of one row set is not supported.
- **Display-mode guardrail on document open.** If a document with row sets is opened in a non-Outline-Compact mode (e.g., via legacy link), the renderer falls back to displaying the first row set's dataset as a flat grid; row-set structure is not lost from the model but is not visualized.

### Open and Edit in New Tab for Multi-Selected Library Objects (BCIN-8039)

- **Surface scope**: "Open in New Tab" and "Edit in New Tab" are available only on Library Home (first-party / FA surface); both entries are explicitly excluded from all embedding and add-in surfaces.
- **MAX_TABS=10 cap**: when the multi-selection count exceeds 10 objects, both context menu entries are suppressed entirely; the threshold is a named design constant and a testable boundary.
- **URL encoding**: tabs are opened using `viewMedia` URL encoding; correct parameter construction is a design contract (CT1–CT41 coverage).
- **Pendo tracking**: two analytics events are expected on each invocation — `LIBRARY_ITEM_CONTEXT_MENU_OPEN_IN_NEW_TAB` and `LIBRARY_ITEM_CONTEXT_MENU_EDIT_IN_NEW_TAB`; absence of these events is a regression signal.
- **Privilege boundary**: view-only users must not be able to invoke "Edit in New Tab"; the context menu entry must be absent or disabled for users lacking edit privileges. This was a blocking finding (BF-1) in phase 5a review.
- **Plan scale**: final validated QA plan covers 49 scenarios across 10 canonical top layers, including 3 end-to-end journey-typed scenarios; 35 mandatory coverage candidates and 38 scenario units were mapped in phase 3.
- **Design contracts**: 41 design contracts (CT1–CT41) were identified from Confluence and Jira evidence; all are required to be covered before the plan is considered complete.
- **QA pipeline halts**: the orchestration run encountered three validation-failed halts — phase 4b (silent privilege-boundary coverage regression), phase 5a (missing context audit row and removed scenario without source evidence), and phase 6 (unchanged rewrite claim). These are process signals indicating the privilege boundary and embedding-exclusion scenarios require explicit traceability.
- **Phase 5a blocking findings**: BF-1 duplicate privilege boundary scenario, BF-2 non-canonical top-layer assignments, BF-3 missing artifact lookup; all three must be resolved before the plan can proceed to execution.
- **Parallel execution**: AC3 explicitly requires that multiple reports can execute in parallel when opened via this feature; parallel execution load and ordering behavior are in scope for regression.

### Regression watches (analog gates)

- **DateTime attribute (BCIN-8247, HIGH × 3 gates)**: three scenarios gate on BCIN-8247 being resolved before the DateTime add-to-filter path is considered passing; on the tree-view surface (BCIN-8099) the symptom is DateTime element → "Incorrect Date/Time value" on add-to-filter.
- **Selection state (BCIN-8241, HIGH × 1 gate)**: one scenario gates on BCIN-8241 for selection persistence after incremental scroll; this is the highest-risk regression on the BCIN-8099 tree because multiple expanded nodes amplify the lost-selection failure mode.
- **String attribute right-click filter (BCIN-8235)**: fixed defect (context-menu add-to-filter empty-element-list predicate error); covered as a regression watch to confirm the fix holds, re-run against both the BCIN-7624 data-explorer surface and the BCIN-8099 tree.

### Cross-cutting quality attributes

- **Error recovery (BCIN-7624 / BCIN-8099)**: server error during browse and filter-qualification creation failure both require graceful UI recovery with actionable messaging; async load-dialog dismiss must clear the inline loading spinner (XF pattern applied on BCIN-8099).
- **Security**: hierarchy access is restricted by entitlements; view-mode DnD prevention is enforced at the UI layer (BCIN-7624). Copy commands hidden from consumer-only sessions (BCED-4819). Edit in New Tab hidden/disabled for view-only users (BCIN-8039).
- **i18n**: non-English UI labels and non-ASCII element values must display correctly and survive round-trip into filter qualifications (BCIN-7624); localized browse labels (no-attributes / no-elements messages) and non-ASCII element values must render correctly and round-trip into Report Filter labels (BCIN-8099); copy command labels appear in all supported Library locales and menu width must not clip long translations — de-DE, ja-JP, zh-CN tested (BCED-4819); iOS disabled-state message and row-set affordances must be localized (BCIN-3830).
- **Accessibility**: full keyboard navigation through the hierarchy tree and screen-reader announcements for expand/collapse and selection state (BCIN-7624); the new copy menu item must be keyboard-reachable from all three entry points, expose an accessible name, announce on screen readers, and the Layers panel context menu requires Shift+F10 / context-menu key parity with right-click (BCED-4819).
- **Performance baseline (BCIN-7624)**: initial hierarchy panel render must complete in <3 s; each incremental fetch in <2 s under nominal load.
- **Deployment parity (BCIN-7624)**: on-premises and cloud deployments are both in scope; no BI Web–specific divergence is expected.
- **Scope boundary (BCIN-7624)**: BCIN-7565 (custom hierarchy element refresh) is partially deferred; scenarios dependent on that fix are tagged Out-of-Scope P3.

### QA coverage summary

- **BCED-4945 prompt import**: QA plan spans 9 canonical sections — EndToEnd, Core Functional Flows, Error Handling, Regression, Compatibility, Security, i18n, Accessibility, and Performance. Acceptance review confirmed comprehensive coverage with resolution of blocking findings BF-1 (Performance/Resilience section) and BF-2 (Browse Values Dialog regression scenario).
- **BCIN-7624 hierarchy browsing**: 96 scenarios, 30 subcategories, 10 canonical layers; phases 1–6 completed; 7 few-shot rewrites in Phase 6 quality refactor; 0 blocking checkpoints, 11 advisory checkpoints.
- **BCIN-8099 report-editor tree view**: 13 canonical sections, ~58 scenarios, 8 derived ACs traced, XF audit 2 applied / 13 skipped, all 17 shipment checkpoints pass.
- **BCIN-3830 Modern Grid Row Sets**: scenarios cover Outline Compact host-mode gating, mutex against column sets / action buttons / microcharts, Format Panel Top/Bottom Section scope, per-row-set filter and manipulation independence, iOS disabled-state messaging, and Excel + Google Sheets plugin payload consumption.
- **BCIN-8039 Open/Edit in New Tab**: 49 scenarios across 10 canonical top layers (incl. 3 end-to-end journey-typed); 41 design contracts (CT1–CT41); coverage gates on surface exclusion, MAX_TABS=10 boundary, viewMedia URL encoding, Pendo events, privilege boundary, and parallel report execution.

## Related

- [[import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945]]
- [[prompt-file-import-datatransfer]] — file import data transfer mechanisms
- [[admin-modeling-application-url]] — application configuration for import functionality
- [[report-editor-selectors]]
- [[browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624]]
- [[tree-view-in-the-library-report-editor-object-browser-data-explorer-bcin-8099-BCIN-8099]]
- [[copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819]]
- [[session-timeout-handling]] — session expiry can interrupt long-running imports
- [[language-preference-requires-relogin]]
- [[system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681]]
- [[xf_post_save_dirty_flag_clearing_atomic_with_persistence]] — per-row-set dirty tracking still resolves via a single atomic dossier save
- [[modern_grid_display_modes]]
- [[modern_grid_column_sets_and_action_buttons]]
- [[dossier_ios_capability_gating]]
- [[excel_plugin_response_payload_contract]]
- [[google_sheets_plugin_response_payload_contract]]
- [[format_panel_scope_selector]]
- [[xf_mode_flag_leaks_across_navigation_entry_points]]
- [[xf_browser_refresh_on_orphaned_navigation_state]]
- [[xf_action_button_gated_during_initial_render_not_only_inflight]]
- [[xf_parent_close_confirm_must_fire_regardless_of_child_modal_state]]
- [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]] — XF pattern APPLIED (async load dialog dismiss clears the spinner) on BCIN-8099
- [[xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces]] — XF pattern APPLIED (shared filter-selection handlers regressed on legacy surfaces) on BCIN-8099
- strategy-test domain-skills `bi-web/url-api-prompt-answers.md` — URL-parameter answering (`valuePromptAnswers`, `elementsPromptAnswers`, `objectsPromptAnswers`, `promptsAnswerXML`) — the browser/URL-level equivalent of `populateAnswers()`
- strategy-test domain-skills `library/prompt-concepts.md`, `library/prompt-answering-ui.md`, `bi-web/prompt-authoring.md` — UI-level prompt authoring/answering

## Evidence

- **BCED-4945** — original Jira ticket mapping all 6 prompt types and their "Allow element import" support; web-dossier import file enhancement initiative.
- BCED-4945 investigation conducted on the BiWeb environment (`tec-l-1183620.labs.microstrategy.com`, MicroStrategy Tutorial project) with systematic creation and testing of all 6 prompt types; test prompts include single-attribute qualifications (Category, Subcategory), hierarchy qualifications, and a multi-section attribute qualification with 5 attributes, saved to Shared Reports > BCED-4945.
- BCED-4945 QA plan acceptance review confirms coverage across all functional areas; blocking findings BF-1 (Performance/Resilience section) and BF-2 (Browse Values Dialog regression scenario) resolved.
- **BCIN-7624** — Primary Jira story: Browse Attributes Elements inside a User Hierarchy (Done, 26.06; flat data explorer + drag/right-click add-to-filter; documented no-tree limitation closed by BCIN-8099). Design doc: https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6139642126/BCIN-7624+Browse+Attribtues+Elements+inside+a+User+Hierarchy
- **BCIN-7391** — Core parent story underpinning the hierarchy browsing capability.
- **BCIN-7565** — Custom hierarchy element refresh (partially deferred); Out-of-Scope P3 scenarios tagged accordingly.
- **BCIN-8099** — Feature (Highest, In Progress, target 26.07): tree view in the report object browser (Data Explorer). SPLIT FROM BCIN-7624. QA owner Xue Yin. Customer driver: ResMed (Cognos → Library migration).
- **BCIN-8099 Figma** — Data Explorer spec, page "BCIN-8099 Support tree view in the report object browser" (node 105-5483, UX in Refinement): tree/list toggle, Data Explorer loading spinner, caret-expand drill, object-path display.
- **BCIN-8099 live BI Web parity capture** (tec-l-1183620, Tutorial): `changeFormat` tree toggle + full `Geography → Country → USA → child attrs` drill; MDX-cube report editor shows no All Objects / no tree (`document.getElementById('changeFormat') === null`).
- BCIN-8099 QA plan: 13 canonical sections, ~58 scenarios, 8 derived ACs traced, XF audit 2 applied / 13 skipped, all 17 shipment checkpoints pass.
- **BCIN-8235** — Fixed defect: string attribute right-click add-to-filter (context-menu add-to-filter empty-element-list predicate error); covered as regression watch (FR-5 quality refactor) and re-run against the BCIN-8099 tree.
- **BCIN-8241** — Open defect (HIGH): selection state lost after incremental scroll; analog gate applied to one scenario (FR-3 quality refactor); highest-risk regression on the BCIN-8099 multi-expanded-node tree.
- **BCIN-8247** — Open defect (HIGH): DateTime attribute add-to-filter failure ("Incorrect Date/Time value"); analog gate applied to three scenarios (FR-2 quality refactor).
- QA plan phases 1–6 completed for BCIN-7624; 96 scenarios, 30 subcategories, 10 canonical layers; 7 few-shot rewrites applied in Phase 6 quality refactor; 0 blocking checkpoints, 11 advisory checkpoints.
- `output/qa-plan-orchestrator/BCED-4819/context/jira_issue_BCED-4819.md` — feature title, Wells Fargo customer driver, 26.07 target release, scope of "copy a group of contents cross pages".
- `output/qa-plan-orchestrator/BCED-4819/context/confluence_design_BCED-4819.md` — design spec describing the three entry points (canvas context menu, group header menu, Layers panel context menu) and free-form vs responsive layout handling.
- `output/qa-plan-orchestrator/BCED-4819/context/figma_design_BCED-4819.md` — menu placement and label specifications for Copy Selector / Copy Group commands.
- `output/qa-plan-orchestrator/BCED-4819/context/jira_related_issues_BCED-4819.md` — related selector/group copy stories that establish regression surfaces.
- `output/qa-plan-orchestrator/BCED-4819/qa_plan_final.md` — consolidated scenario matrix covering entry-point parity, layout matrix, target-wiring preservation, undo/redo, i18n, a11y, permissions, and performance.
- **BCIN-3830** — Modern Grid Row Sets (Outline Compact multi-row-set authoring). `knowledge/raw/qa-plan-orchestrator/BCIN-3830/` — QA plan orchestrator run output, including scenarios for Outline Compact host-mode gating, mutex against column sets / action buttons / microcharts, Format Panel Top/Bottom Section scope, per-row-set filter and manipulation independence, iOS disabled-state messaging, and Excel + Google Sheets plugin payload consumption.
- BCIN-3830 acceptance criteria: Outline Compact as sole host mode; advanced column-control mutex; two-tier Format Panel scope; per-row-set independence with vertical shared-column stacking; iOS capability message; plugin payload shape update.
- **BCIN-8039** — Primary Jira story: Open and Edit in New Tab for Multi-Selected Library Objects (AC1–AC3). `jira_issue_BCIN-8039.md`, `jira_related_issues_BCIN-8039.md` — Jira sub-agent output.
- `confluence_design_BCIN-8039.md` — design documentation including the MAX_TABS constant, surface exclusions, and viewMedia URL scheme.
- `design_contracts_BCIN-8039.md` — full CT1–CT41 design contract enumeration covering visibility rules, Pendo events, embedding exclusions, and privilege boundary.
- `phase3_output.md` (BCIN-8039) — coverage mapping: 35 mandatory candidates (C1–C35), 38 scenario units (S1–S38), 3 AC traceability rows.
- `phase4a_output_r1.md` (BCIN-8039) — 44 scenarios across 39 subcategories with full CT1–CT41 design contract coverage.
- `phase4b_output_r1.md` (BCIN-8039) — 51 executable scenarios across all canonical top layers; Journey Synthesis Table (10 rows).
- `phase5a_review_output_r1.md` (BCIN-8039) — blocking findings BF-1 (duplicate privilege boundary), BF-2 (non-canonical layers), BF-3 (missing artifact lookup); disposition: return phase5a.
- `halt_phase4b.md`, `halt_phase5a.md`, `halt_phase6.md` (BCIN-8039) — validation-failure halt records.
- MicroStrategy Web SDK docs (www2.microstrategy.com/producthelp/Current/WebSDK) + internal "Usage of Prompts" doc (Confluence 863566326), extracted 2026-05-07.
- **BCFR-3695** — `{&PromptN&}` token resolution: all five tokens must resolve; unresolved placeholder = failure.
- Migrated verbatim from strategy-test `domain-skills/library/prompt-reference.md` (2026-06-16 domain-skills knowledge/operational split).

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0