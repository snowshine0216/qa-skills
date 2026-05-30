**Purpose:** Library 26.07 — free-form vs responsive (automatic) layout per page and per panel: how to toggle, what survives save+reopen, and which DOM signals are authoritative.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./groups.md](./groups.md), [./panel-stack.md](./panel-stack.md), [./pages-and-chapters.md](./pages-and-chapters.md), [./verification.md](./verification.md)

## Free-form toggle lives on the main authoring toolbar — there is NO right-click "Switch Layout" menu in Library 26.07 (that path exists only in BI Web).

```text
data-feature-id: "authoring-toolbar-toggle-manual-mode"  (idx ≈ 27)

OFF: class="item toggleManualMode"     tooltip="Convert to Free-form Layout"
ON:  class="item toggleManualMode on"  tooltip="Convert to Automatic Layout"
```

A LAYERS panel slides in on the right when free-form is active. The toggle is **click-once, no confirmation** — the conversion is in-place and reversible.

```bash
# Detect current layout
playwright-cli --raw eval '() => {
  const btn = document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]");
  return { isFreeForm: btn?.classList.contains("on"), found: !!btn };
}'
# Flip
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]").click()'
```

## Canonical authoring flow — insert in responsive, then flip to free-form

Free-form applied AFTER inserting units in the default responsive layout **preserves placement**: text on top, bar in middle, panel stack below — post-conversion canvas matches pre-conversion vertical order, and no content is reset. The free-form state survives Save + Reopen with inline `top:` / `left:` styles persisted (verified: VIBox `top:56.1654px` persisted).

**This is the recommended pattern for any free-form fixture** — easier to insert units in the default responsive grid first, then flip the page once at the end.

## Two GroupContainer flavors — only one is a user group

Free-form mode wraps the page's widgets in a **framework-level** `.mstrmojo-GroupContainer` that is present whenever the layout is free-form, with **zero user groups**. The `.mstrmojo-VIGroup` selector that was used in older versions returns 0 on Library 26.07; it is a different (BI Web-era) class.

| Selector | What it counts | Reliable for user-group count? |
|---|---|---|
| `.mstrmojo-GroupContainer` | Both framework wrappers AND user groups | No — sums everything |
| `.mstrmojo-GroupContainer .mstrmojo-GroupContainer` (descendant) | Anything nested inside the page-level wrapper | **No** when panel stacks are in free-form (each panel adds its own framework `.mstrmojo-GroupContainer`) |
| `.mstrmojo-GroupContainer` filtered by `parentElement?.classList?.contains("mstrmojo-GroupContainer")` | Only user groups (framework wrappers have parent `.GroupLayerNode`) | **YES** — canonical |
| `.mstrmojo-VIDocRelativePanel` | Page panel wrapper — ALWAYS present in view mode regardless of layout | **No** — do not use to detect layout |

```bash
# Canonical user-group count (works across all 26.07 panel-layout combinations)
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return userGroups.length;
}'
```

In a dashboard with `1 page (free-form) + 1 panel stack with 2 free-form child panels + 1 user group per panel`:

- Total `.mstrmojo-GroupContainer` = 5 (1 page + 2 panels + 2 user groups)
- `.mstrmojo-GroupContainer .mstrmojo-GroupContainer` descendant count = 4 (everything inside page)
- Parent-is-GroupContainer filter = **2** (true user-group count)

## Per-page layout-mode state is serialized and persists across save + reopen

The free-form toggle is **per-page**, not chapter-wide or dashboard-wide, and the state is part of the page definition — NOT session UI state. Verified in a 6-page dashboard (3 chapters × 2 pages, alternating freeform/responsive): every page reopens in its saved layout mode without any re-flip.

**Per-panel layout is also independent and persists** — see [`./panel-stack.md`](./panel-stack.md) for the per-panel toggle path.

> Newly-added pages (within the same authoring session) **default to responsive** and need an explicit flip — see [`./pages-and-chapters.md`](./pages-and-chapters.md) § "Free-form layout RESETS to responsive on each new page".

## Responsive (Automatic) layout does NOT support grouping

Library 26.07 enforces "responsive layout → no grouping" as a hard product gate:

- Multi-selecting 2+ widgets in responsive layout → context menu has only `Paste Formatting` (disabled) and `Copy to`. The Group entry that exists in free-form is **absent**.
- Visualization-Options kebab has no Group entry in responsive layout.
- Menubar Insert menu has only `Browse Objects...` and `Add Data`; Format menu has only theme/palette/format-container items. No Group anywhere.

This is a **product constraint**, not a tool failure — Library responsive uses an auto-flow row/column model where the "group" abstraction does not apply. Group operations require position preservation, which only free-form provides.

```bash
# Detect responsive-layout grouping availability before attempting AC-style group operations
playwright-cli --raw eval '() => {
  const isFreeForm = document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]")?.classList?.contains("on");
  return { groupingAvailable: !!isFreeForm, currentLayout: isFreeForm ? "free-form" : "responsive" };
}'
```

**Implication for fixture planning:** any "responsive-layout group of N widgets" fixture is **impossible** in Library 26.07 via UI. Options: (a) flip to free-form before grouping (changes post-condition), (b) skip the group step, or (c) re-scope / file a BCED defect.
