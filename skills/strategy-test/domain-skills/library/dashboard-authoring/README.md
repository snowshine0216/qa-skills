**Purpose:** Entry point for creating and configuring Dashboards (Dossiers) in Library 26.07. Start with [`./lifecycle.md`](./lifecycle.md) for the core flow (create → add page → change viz → add data → Save As); the other topics below are the deeper specifics gathered from BCED-4819 batch authoring.
**Related:** [../selector-catalog.md](../selector-catalog.md), [../document-authoring.md](../document-authoring.md), [../report-authoring.md](../report-authoring.md), [../consumption-view.md](../consumption-view.md), [../filter-panel.md](../filter-panel.md), [../search-box-selector.md](../search-box-selector.md), [../personal-views.md](../personal-views.md), [../../bi-web/dashboard-authoring.md](../../bi-web/dashboard-authoring.md), [../../../workflows/report-based-authoring.md](../../../workflows/report-based-authoring.md), [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md), [../../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md)

**Cross-surface rules (read FIRST):**
- [../../_shared/dashboard-preflight.md](../../_shared/dashboard-preflight.md) — required dataset decision before any "Create New" → "Dashboard" click
- [../../_shared/selector-recipe.md](../../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../../_shared/drag-drop-failure.md](../../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../../_shared/prompt-on-first-run.md](../../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
- [../../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule

> **Pre-flight required:** see [`../../_shared/dashboard-preflight.md`](../../_shared/dashboard-preflight.md) before any "Create New" → "Dashboard" click. The "Blank Dashboard" path also forces a dataset choice on first save.
## Library card multi-select must click the selectionMask overlay, not the card title

```text
.mstrd-DossierItem-selectionMask[aria-label^="BaseReport"]
```

Evidence: In Home multi-select mode, clicking `.mstrd-DossierItem-name-text` times out with 'mstrd-DossierItem-selectionMask intercepts pointer events'. The overlay `.mstrd-DossierItem-selectionMask` (role=button, aria-pressed toggles false->true, aria-label='<Name> <Type>') is the real selection target. Clicking it flips aria-pressed=true and increments the footer counter '<n> items selected'. Verified selecting BaseReport + DSH_BasicGrid -> '2 items selected'.
## Create Snapshot max-10 selection limit is enforced by REMOVING the toolbar action when >10 items are selected (not by a disabled attribute or a 'max 10' tooltip); it is count-driven and reversible at 10.

```text
selection tracked via class .mstrd-DossierItem--selected (aria-selected stays null). Count = document.querySelectorAll('.mstrd-DossierItem--selected').length. Toolbar action = [data-feature-id="library-item-multi-select-bar-create-multi-snapshots"] (present at 1..10, absent at >=11).
```

Evidence: Library 26.07 Home, Grid/Tile multi-select mode. Selected 9 then 10 then 11 eligible Reports/Dashboards. At 9 and 10 selected the bottom multi-select toolbar action [data-feature-id=library-item-multi-select-bar-create-multi-snapshots] was PRESENT and enabled (no disabled attr, aria-disabled null, opacity 1, pointer-events auto; toolbar read 'N items selected Add to Group Create Snapshot Done'). At 11 selected the Create Snapshot BUTTON was REMOVED from the DOM entirely (querySelector -> null, 0 matches for [data-feature-id*=create-multi-snapshots] anywhere, no overflow/kebab); toolbar collapsed to 'Add to Group Done'. Deselecting back to 10 restored the enabled Create Snapshot action. No 'max 10' text message is shown.
## Topics

- [lifecycle.md](./lifecycle.md) — **core lifecycle**: create (with-dataset / blank), add page, navigate pages, change visualization type, build a report-backed dataset, add data, Save As to a folder, prompt-on-first-run, and the toolbar/PV invariants.
- [create-flow.md](./create-flow.md) — most-reliable Create Dashboard path (Template picker → `Blank Dashboard`); `Add Data` tab checkbox gotcha; the Existing Dataset picker (drill folders, search-doesn't-filter).
- [insert-toolbar.md](./insert-toolbar.md) — full `authoring-toolbar-*` `data-feature-id` inventory; submenu vs single-click; **selection-context insert rule**; per-widget specifics (Text, Image, Shape, Visualization gallery + KPI subtypes).
- [layout-modes.md](./layout-modes.md) — free-form toggle (`authoring-toolbar-toggle-manual-mode`); placement preservation; the **two GroupContainer flavors** and the canonical user-group selector; per-page persistence; **responsive layout does NOT support grouping** (product gate).
- [groups.md](./groups.md) — multi-select via dispatched native `MouseEvent`; context menu via dispatched `contextmenu`; user-group as nested `.mstrmojo-GroupContainer`; heterogeneous-member groups; edge-click for group-as-unit; whole-group Copy/Duplicate/Move (26.07); **nested user-groups not supported** (product gate).
- [panel-stack.md](./panel-stack.md) — Panel Stack widget: the **3 kinds** + classes; add/switch panels (pixel-mouse required); **per-panel layout-mode independence**; DOM hierarchy used by selection/group; view-mode tab-hidden-content gotcha.
- [panel-grid-bind.md](./panel-grid-bind.md) — populate an in-panel Grid with an attribute + metric; select → re-activate DATASETS dock (async swap) → double-click; persists across Save+reload.
- [information-window.md](./information-window.md) — Information Window + Selector Window: dedicated `authoring-toolbar-info-window` button, the 2 kinds, inserted PanelStackBox-overlay shape, and the MenuButton-not-Menu-item gotcha.
- [pages-and-chapters.md](./pages-and-chapters.md) — `Add Chapter` / `Add Page`; new-page **free-form layout reset**; sidebar swap to TOC (workaround); per-page DOM ephemerality; view-mode TOC dropdown.
- [default-grid.md](./default-grid.md) — every page seeds one empty `Visualization 1` Grid; deletion gated by "≥ 1 other widget on page"; in-place kebab `Change Visualization…` preserves data binding.
- [verification.md](./verification.md) — two-pass in-DOM vs visible counts; canonical user-group count; per-widget membership via `contains()`; filter has-targets indicator; vis-as-filter LAYERS icon `ut521`; toolbar disabled-control contract; Invalid-URL probe for stale object IDs.

## Cross-folder

Selector authoring (FilterBox / Legend Selector / vis-as-filter mechanism, Style inventory, target binding flow, Copy/Move/Duplicate, product gaps) lives in the sibling [../selector-catalog.md](../selector-catalog.md) and [../selector-catalog/](../selector-catalog/).

## When to add a new topic file here

Following SKILL.md § "Capture & consolidate (self-owned evolution)", promote a finding to this sub-folder when:

- It applies beyond a single BCED ticket and is non-obvious from existing files.
- It contains a copy-pasteable snippet (selector, eval, pixel-mouse coordinate flow).
- It maps to a coherent dashboard-authoring sub-topic that the existing files don't already cover. Otherwise update an existing file in place.

Run consolidation against `drafts/inbox.md` per the rules in SKILL.md, not mid-session.
