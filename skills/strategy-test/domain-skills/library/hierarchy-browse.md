**Purpose:** Library Report Editor hierarchy browse panel (a.k.a. Data Explorer) — DOM contract for navigating user hierarchies, filtering attributes / elements, and clearing rows from the Report Filter.
**Related:** [./report-authoring.md](./report-authoring.md), [./report-editor.md](./report-editor.md), [./filter-panel.md](./filter-panel.md), [../../interaction-skills/network-injection.md](../../interaction-skills/network-injection.md)

> **Surface scope.** This file is the Library `Data Explorer` panel inside the **Report Editor** (the one that browses user hierarchies via the ALL OBJECTS combobox). It is NOT the dossier sidebar `Filter Panel` — see [./filter-panel.md](./filter-panel.md) for that.

## Navigation contract — single-click, no expand chevron

Hierarchy browse is a single-click drill, not a tree-expand. Each click replaces the panel contents with the next level:

```
hierarchy   →  attribute list
attribute   →  element list
element     →  child attribute list
child attr  →  child element list   (continues until a stop condition)
```

There is no `+` / `▸` chevron — clicking the row IS the drill. Don't look for an expand toggle.

## Reach the Data Explorer panel

Once ALL OBJECTS is at the **MicroStrategy Tutorial** root, the Data Explorer panel shortcut tile is reachable directly:

```bash
playwright-cli click "[data-feature-id='dataExplorer-shortcut']"   # or via snapshot ref
```

> **Gotcha:** the ant-select-tree route to choose a folder needs real-mouse coordinates (see [`../../interaction-skills/dropdowns.md`](../../interaction-skills/dropdowns.md) § ant-select-tree). The shortcut tile bypasses that requirement once the schema is at Tutorial root.

## Search input — every browse level

The search input above the panel rows has a **constant** `aria-label` and a **dynamic** placeholder (`Search <CurrentFolder>…`). Match by aria-label, not placeholder.

```javascript
document.querySelector('input[type="search"][aria-label="Type text and hit enter to search."]');
document.querySelector('button[aria-label="Clear search field"]');   // the X
```

Search filters the current level locally. Press Enter to commit; the panel re-renders in place.

## Attribute rows in the panel

Each attribute is a button-like generic:

```javascript
document.querySelectorAll('div[role="button"][tabindex="-1"].icon-objects-attribute');
// row.getAttribute('aria-disabled') === 'false'  on the Tutorial schema (no locked-attribute state)
```

The Tutorial schema does NOT expose a locked-attribute state on these rows — `aria-disabled` is uniformly `false`. To test locked / limit display, use a Workstation-authored fixture; see [`../webstation/attribute-editor.md`](../webstation/attribute-editor.md).

## Filter tab on the report editor

The Filter tab on the Report Editor (which exposes the Report Filter drop zone) is reachable by JS click on the icon:

```javascript
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
```

The drop target inside the panel:

```javascript
document.querySelector('.report-filter-container');   // accepts hierarchy-element drags
```

## Resume Data Retrieval

When the editor is paused (auto-prompt-on-create, deferred data state, etc.), the Resume button surfaces inside a `.btn-wrapper`. Locate the inner icon and walk up to the clickable wrapper — `:has()` is not safe to rely on for `document.querySelector` across all Chromium builds:

```javascript
const icon = document.querySelector('.single-icon-library-resume');
const btn = icon && icon.closest('.btn-wrapper');
if (!btn) throw new Error('Resume button not present — confirm the editor is in a paused state');
btn.click();
```

## Clearing a filter row — chip X is insufficient

A qualification card on the Report Filter has a visible `X` chip. **Clicking the chip does NOT fully clear the row.** The reliable clear is the card's right-click context menu → `Delete`. Dispatch `contextmenu` over the card's centre so the menu anchors over the row (many handlers position from event coordinates):

```javascript
const card = document.querySelector('.report-filter-container .qualification-card');
if (!card) throw new Error('No qualification card on the Report Filter — nothing to clear');
const r = card.getBoundingClientRect();
const cx = Math.round(r.left + r.width / 2);
const cy = Math.round(r.top + r.height / 2);
card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: cx, clientY: cy }));
// then click the "Delete" item by visible text in the resulting context menu
```

Verify in a follow-up snapshot that the card is gone and the report query no longer carries the predicate.

## Network contract — POST /api/hierarchies/{GUID}/dataExplorer

Entry to a hierarchy issues `GET /api/.../attributes?includeBrowsingInfo=true`; per-level element fetches are `POST /MicroStrategyLibrary/api/hierarchies/{HIERARCHY_GUID}/dataExplorer`.

**Element-list responses are cached client-side.** Re-clicking the same attribute does NOT re-fetch — to force a fresh request, navigate up to the parent level and re-enter the attribute.

For failure-injection (forcing the panel into an error state to exercise the silent-failure path), see [`../../interaction-skills/network-injection.md`](../../interaction-skills/network-injection.md). API mocking is the permitted exception under the [SKILL.md](../../SKILL.md) non-negotiables — get explicit user confirmation before enabling it.

## Evidence

BCIN-7624 (2026-05-12 to 2026-05-14): scenarios 1, 4–8, 16, 21, 27, 36–38, 41, 48, 56, 64, 66, 73, 77–79, 83, 88, 92–94, 98–99, 111 confirmed the navigation contract; scenarios 84/86/87 confirmed the dataExplorer URL + caching contract via `Response.prototype.json` monkey-patch.
