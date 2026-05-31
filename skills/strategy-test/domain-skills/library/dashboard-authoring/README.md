**Purpose:** Index of Library 26.07 dashboard-authoring sub-topics promoted out of the canonical [`../dashboard-authoring.md`](../dashboard-authoring.md). The parent file remains the entry point — read it first for the general lifecycle (create, add page, change viz, add data, Save As). This sub-folder collects the deeper Library-26.07 specifics gathered from BCED-4819 batch authoring.
**Related:** [../dashboard-authoring.md](../dashboard-authoring.md), [../selector-catalog.md](../selector-catalog.md), [../README.md](../README.md), [../../_shared/dashboard-preflight.md](../../_shared/dashboard-preflight.md), [../../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md)

## Topics

- [create-flow.md](./create-flow.md) — most-reliable Create Dashboard path (Template picker → `Blank Dashboard`); `Add Data` tab checkbox gotcha; the Existing Dataset picker (drill folders, search-doesn't-filter).
- [insert-toolbar.md](./insert-toolbar.md) — full `authoring-toolbar-*` `data-feature-id` inventory; submenu vs single-click; **selection-context insert rule**; per-widget specifics (Text dbl-click + type, Image single-click, Shape submenu, Visualization gallery + KPI subtypes).
- [layout-modes.md](./layout-modes.md) — free-form toggle (`authoring-toolbar-toggle-manual-mode`, idx ≈ 27); placement preservation; the **two GroupContainer flavors** and the canonical user-group selector; per-page persistence; **responsive layout does NOT support grouping** (product gate).
- [groups.md](./groups.md) — multi-select via dispatched native `MouseEvent`; context menu via dispatched `contextmenu`; user-group as nested `.mstrmojo-GroupContainer`; heterogeneous-member groups; edge-click for group-as-unit; **nested user-groups not supported** (product gate).
- [panel-stack.md](./panel-stack.md) — Panel Stack widget: the **3 kinds** (Panel Stack / Selector Panel / Form Panel) + their classes; add/switch panels (pixel-mouse required); **per-panel layout-mode independence** and the Format-Panel toggle path; DOM hierarchy used by selection/group; view-mode tab-hidden-content gotcha.
- [panel-grid-bind.md](./panel-grid-bind.md) — populate an in-panel Grid with an attribute + metric (default panel-stack end-state); select → re-activate DATASETS dock (async swap) → double-click; persists across Save+reload.
- [information-window.md](./information-window.md) — Information Window + Selector Window: dedicated `authoring-toolbar-info-window` button, the 2 kinds, inserted PanelStackBox-overlay shape, and the MenuButton-not-Menu-item gotcha.
- [pages-and-chapters.md](./pages-and-chapters.md) — `Add Chapter` / `Add Page`; new-page **free-form layout reset**; sidebar swap to TOC (workaround); per-page DOM ephemerality; view-mode TOC dropdown.
- [default-grid.md](./default-grid.md) — every page seeds one empty `Visualization 1` Grid; deletion gated by "≥ 1 other widget on page"; in-place kebab `Change Visualization…` preserves data binding; bound-vs-empty distinction.
- [verification.md](./verification.md) — two-pass in-DOM vs visible counts; canonical user-group count; per-widget membership via `contains()`; filter has-targets indicator; vis-as-filter LAYERS icon `ut521`; Invalid-URL probe for stale object IDs.

## Cross-folder

Selector authoring (FilterBox / Legend Selector / vis-as-filter mechanism, Style inventory, target binding flow, product gaps) lives in the sibling [../selector-catalog.md](../selector-catalog.md).

## When to add a new topic file here

Following SKILL.md § "Capture & consolidate (self-owned evolution)", promote a finding to this sub-folder when:

- It applies beyond a single BCED ticket and is non-obvious from existing files.
- It contains a copy-pasteable snippet (selector, eval, pixel-mouse coordinate flow).
- It maps to a coherent dashboard-authoring sub-topic that the existing files don't already cover. Otherwise update an existing file in place.

Run consolidation against `drafts/inbox.md` per the rules in SKILL.md, not mid-session.
