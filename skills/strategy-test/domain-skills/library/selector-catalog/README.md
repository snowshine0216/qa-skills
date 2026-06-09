**Purpose:** Index of Library 26.07 selector sub-topics promoted out of the canonical [`../selector-catalog.md`](../selector-catalog.md). The parent file remains the entry point — read it first for the 5-subtype overview and the core create-and-bind recipe (insert, source-bind, style, target-bind, deletion) plus the product gaps. This sub-folder collects the deeper Library-26.07 specifics gathered from BCED-4819 batch authoring.
**Related:** [../selector-catalog.md](../selector-catalog.md), [../dashboard-authoring.md](../dashboard-authoring.md), [../dashboard-authoring/README.md](../dashboard-authoring/README.md), [../README.md](../README.md), [../_shared/selector-recipe.md](../../_shared/selector-recipe.md)

## Topics

- [vis-as-filter.md](./vis-as-filter.md) — configure a regular viz (`.mstrmojo-VIBox`) as a filter source via its kebab `Select Target Visualizations` (the working alternative to a gated Legend Selector); the durable `ut521` LAYERS-row signal that survives save + reopen.
- [advanced-subtypes.md](./advanced-subtypes.md) — the three advanced Filter-submenu subtypes (Attribute/Metric, Panel, Parameter selectors): insert, bind-with-data, container-scope validity, and the create-the-parameter-first flow. Verified in BCED-4819 rounds 2–3.
- [relocation.md](./relocation.md) — Duplicate / Copy To / Move (all on the `[aria-label="Context Menu"]` hover-button); target- and format-preservation rules; re-find-by-trait; FilterBox-scoped has-targets check; layout-mode placement; transient-error retry.

## Cross-folder

The core selector reference — 5 Filter-submenu subtypes overview, source-binding gesture, Style picker inventory, the canonical 3-step target-bind flow, deletion, and the 26.07 product gaps — lives in the parent [../selector-catalog.md](../selector-catalog.md).

## When to add a new topic file here

Following SKILL.md § "Capture & consolidate (self-owned evolution)", promote a finding to this sub-folder when:

- It applies beyond a single BCED ticket and is non-obvious from existing files.
- It contains a copy-pasteable snippet (selector, eval, pixel-mouse coordinate flow).
- It maps to a coherent selector sub-topic that the existing files don't already cover. Otherwise update an existing file in place.

Run consolidation against `drafts/inbox.md` per the rules in SKILL.md, not mid-session.
