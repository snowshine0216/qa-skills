**Purpose:** Index of Library report-authoring sub-topics promoted out of the canonical [`../report-authoring.md`](../report-authoring.md). The parent file remains the entry point — read it first for the end-to-end workflows (create a blank report → add objects to rows/columns → view filter → save to a folder → sort). This sub-folder collects the deeper specifics gathered from live runs (BCDA-8653, BCIN-8324 and earlier).
**Related:** [../report-authoring.md](../report-authoring.md), [../report-editor.md](../report-editor.md), [../README.md](../README.md), [../prompt-answering-ui.md](../prompt-answering-ui.md), [../hierarchy-browse.md](../hierarchy-browse.md), [../consumption-view.md](../consumption-view.md), [../../bi-web/report-authoring.md](../../bi-web/report-authoring.md), [../../bi-web/report-save.md](../../bi-web/report-save.md)

> **Read first — the two commit paths are asymmetric.** `File > Save` is a **two-click** commit: the User Comments dialog must be committed via `.mstrmojo-Button.okBtn` or the save silently never fires (empty network log, no error). `File > Save As...` is a **one-click** commit whose dialog embeds User Comments inline and has no such step. Copying one recipe onto the other is a classic false-FAIL generator — see [`./save-and-save-as.md`](./save-and-save-as.md).

## Topics

- [save-and-save-as.md](./save-and-save-as.md) — the **two commit paths** and their asymmetry; menu actuation via `data-feature-id` (not the `.mnu-*` row pixel-centre); SaveAsEditor dialog fields; Confirm Overwrite; the Save-As **dirty-flag defect** and its in-place-Save control; instance reuse (`reuseInstance`); session-invalidation data loss.
- [template-and-certify.md](./template-and-certify.md) — **Set as Template** and **Certified Report**: the inline Save-As checkboxes (NBSP label trap), the File-menu and title-bar oracles, and the two *different* follow-up requests that apply them.
- [prompts.md](./prompts.md) — prompted-report behavior: editor vs consumption re-prompt controls, the **fresh-nav + Resume** rule for reading a saved default, Save-As prompt options and `saveAsWithAnswers`, element-list/object/chained prompts, personal saved answers.
- [object-browser.md](./object-browser.md) — the ALL OBJECTS / REPORT OBJECTS panel: Create New > Report, tree/list toggle, parent-folder walking, search + empty states, context-menu scoping, and the reads that silently lie.
- [data-explorer.md](./data-explorer.md) — element browsing: the `dataExplorer` endpoint, tree-mode pagination, selection semantics, drag-to-commit, cube scoping, and the fetch-failure + recovery surface.
- [report-filter.md](./report-filter.md) — the Report Filter / View Filter predicate model: `Based On`, the element grid (`/elements`, distinct from `dataExplorer`), predicate merging, the 500 surface, and the Intelligent-Cube filter model.
- [panels-and-grid.md](./panels-and-grid.md) — editor panel dividers and width transfer, the two-node `.vis-dropzone` trap, what does and does not enter the undo stack, drill-out, and cell Links.
- [export-macros.md](./export-macros.md) — `{&ReportSQL}` / `{&ReportDetails}` export header/footer macros: Excel banner-cell placement, grid offset, Text-Assistant insertion.
- [filter-summary.md](./filter-summary.md) — the pinned filter-summary panel in the consumption view: pin a11y, keyboard/mouse resize, viewport re-clamp, persistence, and the export-render gap.
- [report-identity.md](./report-identity.md) — proving report-vs-cube identity and resolving an object id before trusting a fixture.
- [advanced-sort-report-editor.md](./advanced-sort-report-editor.md) — Advanced Sort on the **report** surface: the xtab cell/header sort menu, opening the `.mstrmojo-AdvancedSortEditorReact` dialog, the L1/L2 Columns selector, object-type Sort-by contents, and the axis-restructure wedge (dialog-reading rules cross-ref [../advanced-sort.md](../advanced-sort.md)).
- [sort-verification.md](./sort-verification.md) — sort **verification methodology**: `.ag-root` read scoping, constant-column positive control, tied-key vs broken-sort discrimination + committed-key oracle, degenerate-oracle traps, and the row-axis metric-sort ceiling.
- [save-as-folder-targeting.md](./save-as-folder-targeting.md) — the session-sticky **"Save in"** folder-targeting half of the Save-As dialog: OBNavigatorPopup tree reseed, scrollIntoView + double-click, assert-before-commit, new-folder cache/reopen, search-matches-objects-not-folders (commit mechanics live in [./save-and-save-as.md](./save-and-save-as.md)).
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
