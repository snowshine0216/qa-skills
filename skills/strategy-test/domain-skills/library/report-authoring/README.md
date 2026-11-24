**Purpose:** Index of Library report-authoring sub-topics promoted out of the canonical [`../report-authoring.md`](../report-authoring.md). The parent file remains the entry point — read it first for the end-to-end workflows (create a blank report → add objects to rows/columns → view filter → save to a folder → sort). This sub-folder collects the deeper specifics gathered from live runs (BCDA-8653, BCIN-8324 and earlier).
**Related:** [../report-authoring.md](../report-authoring.md), [../report-editor.md](../report-editor.md), [../README.md](../README.md), [../prompt-answering-ui.md](../prompt-answering-ui.md), [../hierarchy-browse.md](../hierarchy-browse.md), [../consumption-view.md](../consumption-view.md), [../../bi-web/report-authoring.md](../../bi-web/report-authoring.md), [../../bi-web/report-save.md](../../bi-web/report-save.md)

> **Read first — the two commit paths are asymmetric.** `File > Save` is a **two-click** commit wherever the User Comments dialog appears: it must be committed via `.mstrmojo-Button.okBtn` or the save silently never fires (empty network log, no error). The dialog is setting- and build-dependent (it did not appear on Library 11.6.1200.00452), so the reliable oracle is `POST …/instances/save` 201 — see [`./save-commit-oracle.md`](./save-commit-oracle.md). `File > Save As...` is a **one-click** commit whose dialog embeds User Comments inline and has no such step. Copying one recipe onto the other is a classic false-FAIL generator — see [`./save-and-save-as.md`](./save-and-save-as.md).

## Topics

- [save-and-save-as.md](./save-and-save-as.md) — the **two commit paths** and their asymmetry; menu actuation via `data-feature-id` (not the `.mnu-*` row pixel-centre); SaveAsEditor dialog fields; Confirm Overwrite; the Save-As **dirty-flag defect** and its in-place-Save control; instance reuse (`reuseInstance`); session-invalidation data loss.
- [template-and-certify.md](./template-and-certify.md) — **Set as Template** and **Certified Report**: the inline Save-As checkboxes (NBSP label trap), the File-menu and title-bar oracles, and the two *different* follow-up requests that apply them.
- [prompts.md](./prompts.md) — prompted-report behavior: editor vs consumption re-prompt controls, the **fresh-nav + Resume** rule for reading a saved default, Save-As prompt options and `saveAsWithAnswers`, element-list/object/chained prompts, personal saved answers.
- [object-browser.md](./object-browser.md) — the ALL OBJECTS / REPORT OBJECTS panel: Create New > Report, tree/list toggle, parent-folder walking, search + empty states, context-menu scoping, and the reads that silently lie.
- [data-explorer.md](./data-explorer.md) — element browsing: the `dataExplorer` endpoint, tree-mode pagination, selection semantics, drag-to-commit, cube scoping, and the fetch-failure + recovery surface.
- [report-filter.md](./report-filter.md) — the Report Filter / View Filter predicate model: `Based On`, the element grid (`/elements`, distinct from `dataExplorer`), predicate merging, the 500 surface, and the Intelligent-Cube filter model.
- [panels-and-grid.md](./panels-and-grid.md) — editor panel dividers and width transfer, the two-node `.vis-dropzone` trap, what does and does not enter the undo stack, drill-out, cell Links, and the EDITOR-panel **Remove All** menu (disabled, not hidden, when not permitted).
- [grid-reading.md](./grid-reading.md) — reading grid contents: VIEW-mode empty metric headers, row-spanned outer levels, editor preview vs VIEW result, ag-grid virtualization, whole-grid density.
- [editor-entry-and-app-context.md](./editor-entry-and-app-context.md) — entering the editor under a custom app: `applicationId` only on full loads, consumption → Edit as the representative entry, retrying an Edit click that did not register.
- [export-macros.md](./export-macros.md) — `{&ReportSQL}` / `{&ReportDetails}` export header/footer macros: Excel banner-cell placement, grid offset, Text-Assistant insertion.
- [advanced-pdf-settings.md](./advanced-pdf-settings.md) — File > Report Properties > Export Options > **Advanced PDF Settings**: File-menu entry (the toolbar button can be inert), Done (session `PUT`) vs File > Save (`instances/save`), stored values read from the editor-load response, the Auto-Text `{` picker (keyboard before RRE v1.2612.194, mouse after), the unnamed Apply All select, no typed decimals under a decimal-comma UI.
- [filter-summary.md](./filter-summary.md) — the pinned filter-summary panel in the consumption view: pin a11y, keyboard/mouse resize, viewport re-clamp, persistence, and the export-render gap.
- [report-identity.md](./report-identity.md) — proving report-vs-cube identity and resolving an object id before trusting a fixture.
- [advanced-sort-report-editor.md](./advanced-sort-report-editor.md) — Advanced Sort on the **report** surface: the xtab cell/header sort menu, opening the `.mstrmojo-AdvancedSortEditorReact` dialog, the L1/L2 Columns selector, object-type Sort-by contents, and the axis-restructure wedge (dialog-reading rules cross-ref [../advanced-sort.md](../advanced-sort.md)).
- [sort-verification.md](./sort-verification.md) — sort **verification methodology**: `.ag-root` read scoping, constant-column positive control, tied-key vs broken-sort discrimination + committed-key oracle, degenerate-oracle traps, and the row-axis metric-sort ceiling.
- [save-as-folder-targeting.md](./save-as-folder-targeting.md) — the session-sticky **"Save in"** folder-targeting half of the Save-As dialog: OBNavigatorPopup tree reseed, scrollIntoView + double-click, assert-before-commit, new-folder cache/reopen, search-matches-objects-not-folders (commit mechanics live in [./save-and-save-as.md](./save-and-save-as.md)).
- [save-commit-oracle.md](./save-commit-oracle.md) — build- and setting-independent save oracles: File > Save with or without User Comments (`POST …/instances/save` 201), and the Save As "Save in" default that is session-sticky on some builds and the source folder on others.
- [custom-sort-derived-elements.md](./custom-sort-derived-elements.md) — the **Custom Sort...** derived-element flow: auto-created elements + All Others, the Options panel radio groups (Display/Subtotal/All Other, `label.ant-radio-wrapper`), as-opened defaults, data-retrieval resume, the BCFR-6858 session-order failure (DE after an unsaved, executed template edit → `rebuildDocument` 500, iServerCode -2147155974) with its `/manipulations` diagnosis, and the Save-As sweep recipe that saved 18 option-combination reports.
- [metric-editor.md](./metric-editor.md) — the report-embedded **Metric / Formula editor**: Create Metric… → Validate → Save, formula-return-type → data-type mapping, the disabled HTML-content checkbox, and the metric types that need Developer/Workstation.

## Cross-folder

The report **editor chrome** itself — object-browser container/tree selectors, panel resizing axes and persistence, the ALL OBJECTS presentation toggle, and the two-click `File > Save` trap — lives in the sibling [../report-editor.md](../report-editor.md). Prompt **answering** UI (the runtime prompt dialog, per-type flows) lives in [../prompt-answering-ui.md](../prompt-answering-ui.md) and [../prompt-answering-ui/](../prompt-answering-ui/README.md); prompt **concepts** in [../prompt-concepts.md](../prompt-concepts.md). BI Web's report save/authoring equivalents live under [../../bi-web/](../../bi-web/README.md).

## When to add a new topic file here

Following SKILL.md § "Capture & consolidate (self-owned evolution)", promote a finding to this sub-folder when:

- It applies beyond a single ticket and is non-obvious from existing files.
- It contains a copy-pasteable snippet (selector, eval, network oracle).
- It maps to a coherent report-authoring sub-topic that the existing files don't already cover. Otherwise update an existing file in place.

**Keep every file at or under 250 lines** (`.claude/hooks/enforce-line-limit.mjs` is a hard gate). Split by sub-topic, never by concern — no `selectors.md` + `flows.md`.

Run consolidation against `drafts/inbox.md` per the rules in SKILL.md, not mid-session.

## In a shared `playwright-cli` session with concurrent unit activity (multiple scenario dispatches driving the same named session), a search-then-click-Edit navigation from Library home into a report's editor can silently mis-click a stale ref left over from another tab/scenario's earlier `snapshot`, because the accessible name `"Edit"` is reused by multiple unrelated controls across Library surfaces (report-editor toolbar pencil vs. a Subscriptions grid row's inline edit icon). Symptom observed: clicking a ref captured moments earlier from what looked like the report view page instead landed on a Subscriptions row, silently navigating to `Home > Subscriptions` with no error. Also observed a stray `<pre id="rest-evidence">` DOM node (raw JSON payload, ~40 lines) overlaying the top-left of the page — debris from another unit's activity in the same shared browser context. Opening a dedicated tab via `playwright-cli tab-new <url>` for the unit's own work (closed with `tab-close` before exiting) avoided further interference and gave a clean, reproducible editor session; re-snapshotting immediately before every click (never reusing an older snapshot's refs) is the other mitigation.

```text
# Isolate this unit's work in its own tab rather than reusing tab 0 of a busy shared session
playwright-cli tab-new "$REPORT_VIEW_URL"
sleep 3
playwright-cli tab-list   # confirm the new tab is "(current)" before acting
# ... do all work in this tab; re-snapshot immediately before each click ...
playwright-cli tab-close <own-tab-index>   # cleanup before exiting, leaves shared session as found

# Report editor entry: view-mode toolbar pencil is `button "Edit"` (top-right icon strip);
# clicking it appends /edit to the URL and flips the title bar to "<name> ( Editing)".
```

Evidence: BCIN-8194 campaign_c22ad905:master (viewport-resize check), tec-l-1183620
