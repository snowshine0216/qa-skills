# BI Web Authoring Docs Split — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split `bi-web/report-authoring.md` (276 lines) and `bi-web/dashboard-authoring.md` (248 lines) into 5 sibling files so both kernels drop under 200 lines.

**Architecture:** Peel-and-link with sibling files in `skills/strategy-test/domain-skills/bi-web/`. Each peeled file is the single source of truth for its topic; the kernels keep one-line pointer stubs (matching the existing `dashboard-save.md` precedent). Content moves verbatim — no rewrites — so anchor text stays match-compatible with any external snippet.

**Tech Stack:** Markdown documentation. No runtime code changes. Verification by `wc -l` + `grep` (no test runner).

**Reference spec:** [docs/superpowers/specs/2026-05-14-bi-web-authoring-split-design.md](../specs/2026-05-14-bi-web-authoring-split-design.md). Read it before starting.

---

## File Structure

**Files created (all in `skills/strategy-test/domain-skills/bi-web/`):**

| File | Source range | Est. lines | Topic |
|---|---|---|---|
| `report-save.md` | `report-authoring.md` L148–178 | ~35 | Force-save-as flip + Save As dialog mechanic |
| `report-fixture-limits.md` | `report-authoring.md` L215–249 | ~40 | Authoring limits + zero-attribute hierarchy detect |
| `tutorial-i18n-fixtures.md` | `report-authoring.md` L251–272 | ~25 | OOB non-ASCII Tutorial fixtures |
| `dashboard-viz.md` | `dashboard-authoring.md` L167–240 | ~80 | Viz Gallery flow + dataset binding |
| `derived-attribute-editor.md` | `dashboard-authoring.md` L31–47 | ~25 | 26.06 inline Formula Editor recipe |

**Files modified:**
- `bi-web/report-authoring.md` — trim three sections to pointer stubs; update `**Related:**` line
- `bi-web/dashboard-authoring.md` — trim two sections to pointer stubs; update `**Related:**` line
- `bi-web/README.md` — append 5 new topic entries to the topic list
- `bi-web/personal-views.md` — add cross-link to `./derived-attribute-editor.md`
- `skills/strategy-test/SKILL.md` — trim topic descriptions for the two kernels; add 5 new files to the bi-web topic map

**Single responsibility per file (after this plan):**
- Kernels keep their lifecycle/add-to-grid stories; peeled files own one mechanic each.

---

## Pre-flight verification

- [ ] **Step P1: Confirm current line counts and that no prior plan ran**

Run:
```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/elated-lehmann-a4a387
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md \
      skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
ls skills/strategy-test/domain-skills/bi-web/report-save.md \
   skills/strategy-test/domain-skills/bi-web/report-fixture-limits.md \
   skills/strategy-test/domain-skills/bi-web/tutorial-i18n-fixtures.md \
   skills/strategy-test/domain-skills/bi-web/dashboard-viz.md \
   skills/strategy-test/domain-skills/bi-web/derived-attribute-editor.md 2>&1 | head -20
```

Expected:
- `report-authoring.md` = 276 lines
- `dashboard-authoring.md` = 248 lines
- `ls` of new files all report "No such file or directory" (5 misses)

If any of the 5 new files already exist, STOP — a prior plan partially ran. Investigate before proceeding.

---

## Task 1: Create `report-save.md` and trim the Save section

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/report-save.md`
- Modify: `skills/strategy-test/domain-skills/bi-web/report-authoring.md` (replace § Save report force-save-as flip block)

- [ ] **Step 1.1: Write `report-save.md` with the peeled content**

Write the following file:

````markdown
**Purpose:** Save a new BI Web 2021 Design Mode report via the `force-save-as` feature flip — Design Mode has no File menu and the Save As toolbar button is hidden behind a visibleFeatures predicate.
**Related:** [./report-authoring.md](./report-authoring.md), [./object-browser.md](./object-browser.md), [./dashboard-save.md](./dashboard-save.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Save report (Save As) — force-save-as flip

BI Web 2021 Design Mode has **no File menu**. The toolbar `Save` button (`id=tbSave`, `$obj id_mstr66`) is disabled while there are no unsaved changes, and the separate `Save As` button (`id=tbSaveAs`, sharing `cmdid='dSave'`) is hidden by the `visibleFeatures` predicate `!check-design-mode;is-viewable-report;…;force-save-as`.

To open the Save As dialog from Design Mode: flip the report bone's `force-save-as` feature to `true`, then fire the regular Save command.

```javascript
// 1. Force Save As mode on the report bone
microstrategy.bones.UniqueReportID.features['force-save-as'] = true;
// 2. Enable + fire the Save button (model.props.enabled is the source of truth;
//    the view-layer enabled may be stale).
const v = mstr.$obj('id_mstr66');
v.set('enabled', true);
v.fireCommands();
```

The Save As dialog then opens with the folder navigator. Fill the name and submit:

```bash
# 3. Fill the report name
playwright-cli fill '#saveAsReportName' 'MyReport'
# 4. Navigate to a folder via a visible folder link in the dialog
playwright-cli click "text=_strategy-test"
# 5. Submit via input[id=26003] — the type=submit OK button.
#    DO NOT click "#ok" — that targets a generic mstrMsgBox handler and does NOT submit the dialog.
playwright-cli click 'role=button[name="OK"]'
```

> **Why:** Firing Save without flipping `force-save-as` overwrites the underlying template (and can corrupt OOB templates). The Save dialog has two OK buttons that collide on text matching — only `id=26003` (type=submit) actually submits; `#ok` belongs to a generic message-box handler.

The ObjectBrowser dialog used for Save As follows the same pagination pattern as the dataset picker — see [./object-browser.md](./object-browser.md) § 50-item pagination.

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
````

- [ ] **Step 1.2: Verify the new file**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-save.md
head -2 skills/strategy-test/domain-skills/bi-web/report-save.md
```

Expected:
- Line count between 33 and 40
- Line 1 starts with `**Purpose:** Save a new BI Web 2021 Design Mode report`
- Line 2 starts with `**Related:**`

- [ ] **Step 1.3: Trim the source section in `report-authoring.md`**

Read `skills/strategy-test/domain-skills/bi-web/report-authoring.md` lines 148–178 to grab the exact `old_string`. The section runs from `## Save report (Save As) — force-save-as flip` through the line ending `see [./object-browser.md](./object-browser.md) § 50-item pagination.` (immediately before `## Known folder IDs (from env.json)`).

Use Edit with:
- `old_string` = the full block from line 148's `## Save report (Save As) — force-save-as flip` through line 178's `see [./object-browser.md](./object-browser.md) § 50-item pagination.`
- `new_string`:

```markdown
## Save report (Save As)

BI Web 2021 Design Mode has no File menu; the Save As affordance is hidden behind a `force-save-as` feature flip on the report bone.

> **See [`./report-save.md`](./report-save.md)** — force-save-as flip, Save As dialog filling, and the two-OK-button gotcha (`id=26003` vs `#ok`).
```

- [ ] **Step 1.4: Verify the trim**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "force-save-as" skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "report-save.md" skills/strategy-test/domain-skills/bi-web/report-authoring.md
```

Expected:
- Line count between 240 and 255 (was 276; trimmed ~26 net)
- `force-save-as` count = 1 (only the lead-in sentence mentions it)
- `report-save.md` count >= 1 (the new pointer link)

- [ ] **Step 1.5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/report-save.md \
        skills/strategy-test/domain-skills/bi-web/report-authoring.md
git commit -m "docs(strategy-test): peel BI Web report Save flow into report-save.md"
```

---

## Task 2: Create `report-fixture-limits.md` and trim the Fixture limitations section

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/report-fixture-limits.md`
- Modify: `skills/strategy-test/domain-skills/bi-web/report-authoring.md` (replace § Fixture limitations block)

- [ ] **Step 2.1: Write `report-fixture-limits.md` with the peeled content**

Write the following file:

````markdown
**Purpose:** What BI Web Design Mode cannot author — fixtures that must be pre-created via Workstation or REST. Includes the verify-only recipe for zero-attribute user hierarchies.
**Related:** [./report-authoring.md](./report-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../workstation/README.md](../workstation/README.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Fixture limitations — what BI Web Design Mode cannot author

Several scenarios commonly assumed to be authorable from BI Web actually require Workstation (or REST) pre-creation. Don't burn time hunting for a hidden affordance — recognize the limit and route the fixture creation elsewhere.

| Fixture | BI Web Design Mode | Pre-create via |
|---|---|---|
| New User Hierarchy (any attribute composition: empty, single, custom) | Read-only — no Create/New/Add on folder header, toolbar, or right-click of an existing hierarchy node (`oty=14`) | Workstation hierarchy editor |
| Locked-element-list attribute inside a user hierarchy | Lock state is invisible in DOM — every attribute row renders with identical `mstrIcon-lv-a mstrIcon-lv` class and `Browse Elements` title regardless of underlying state | Workstation hierarchy editor |
| Per-user read-only Access Control on a report (View-only, Read+Execute, no Modify) | Properties dialog (`OMD_display`) is strictly read-only — only a Cancel button, no Access Control tab, no Edit Permissions affordance. `Share ...` click is inert at the URL level. | Workstation or REST API |

### Detect zero-attribute user hierarchy (verify a pre-created fixture)

Even though BI Web cannot **author** an empty hierarchy, it can **verify** one — useful after a Workstation hand-off:

```bash
# 1. Switch the object browser to All Objects, navigate to Schema Objects > Hierarchies > Data Explorer
playwright-cli --raw eval "() => {
  const link = Array.from(document.querySelectorAll('#FolderObjectBrowser_display a'))
    .find(a => a.textContent.trim() === 'Data Explorer');
  link.click();
}"
# 2. Real-mouse left-double-click the hierarchy node (programmatic dblclick does NOT trigger)
playwright-cli mousemove <x> <y>
playwright-cli mousedown left; playwright-cli mouseup left
playwright-cli mousedown left; playwright-cli mouseup left
# 3. Wait ~3s, then read deb_DataExplorerStyleObjectBrowser to inspect the attribute list
playwright-cli --raw eval "() => document.querySelector('#deb_DataExplorerStyleObjectBrowser').innerText"
# A zero-attribute hierarchy shows ' 0 items found' under its name;
# non-empty hierarchies list each attribute on its own line.
```

> **Gotcha — stale Properties context menu.** The folder right-click menu (`folderAllModes_cmm1`) populates only on the **first** right-click. Subsequent right-clicks return an empty `cmm` container unless the prior node is removed:
> ```javascript
> document.querySelectorAll('[id^=folderAllModes_cmm]').forEach(n => n.remove());
> ```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
````

- [ ] **Step 2.2: Verify the new file**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-fixture-limits.md
```

Expected: line count between 38 and 48.

- [ ] **Step 2.3: Trim the source section in `report-authoring.md`**

The Fixture limitations block runs from `## Fixture limitations — what BI Web Design Mode cannot author` through the end of the stale-Properties-context-menu gotcha (the closing `> ```` `>` blockquote). It is immediately followed by `## OOB non-ASCII attribute fixtures in Tutorial`.

Use Edit with:
- `old_string` = the full block from `## Fixture limitations — what BI Web Design Mode cannot author` through the closing `> ```` of the stale-cmm gotcha. The closing line is `> ```` immediately before the blank line preceding `## OOB non-ASCII attribute fixtures in Tutorial`.
- `new_string`:

```markdown
## Fixture limitations

Several scenarios commonly assumed to be authorable from BI Web Design Mode actually require Workstation or REST pre-creation.

> **See [`./report-fixture-limits.md`](./report-fixture-limits.md)** — authoring-limits table + zero-attribute hierarchy verification recipe.
```

- [ ] **Step 2.4: Verify the trim**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "Fixture limitations" skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "report-fixture-limits.md" skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "deb_DataExplorerStyleObjectBrowser" skills/strategy-test/domain-skills/bi-web/report-authoring.md
```

Expected:
- Line count between 215 and 230
- `Fixture limitations` count = 1 (only the kept heading)
- `report-fixture-limits.md` count >= 1
- `deb_DataExplorerStyleObjectBrowser` count >= 2 (still referenced in the multi-hierarchy + duplicate-attribute sections that remain in the kernel)

- [ ] **Step 2.5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/report-fixture-limits.md \
        skills/strategy-test/domain-skills/bi-web/report-authoring.md
git commit -m "docs(strategy-test): peel BI Web fixture limits into report-fixture-limits.md"
```

---

## Task 3: Create `tutorial-i18n-fixtures.md` and trim the OOB section

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/tutorial-i18n-fixtures.md`
- Modify: `skills/strategy-test/domain-skills/bi-web/report-authoring.md` (replace § OOB non-ASCII block)

- [ ] **Step 3.1: Write `tutorial-i18n-fixtures.md` with the peeled content**

Write the following file:

````markdown
**Purpose:** OOB non-ASCII attribute and folder fixtures shipped in MicroStrategy Tutorial — use these for i18n / non-ASCII display tests instead of authoring new fixtures.
**Related:** [./report-authoring.md](./report-authoring.md), [./object-browser.md](./object-browser.md), [../library/report-authoring.md](../library/report-authoring.md)

## OOB non-ASCII attribute fixtures in Tutorial

Contrary to the common assumption that MicroStrategy Tutorial ships ASCII-only schema objects, the project includes **German-named** attributes and folders under `Schema Objects > Attributes`. Use these for i18n / non-ASCII display tests without authoring new fixtures.

| Object | Path | Notes |
|---|---|---|
| `SGB-Trägerschaft` (attribute, `oid=F1A7DE2A423CACC029D24BB0472C63A7`) | Schema Objects > Attributes > SGB-Träger | Renders in Report Filter labels and browse panel |
| `Unterbeschäftigung_AST` (metric) | Schema Objects > Metrics | German underscore-suffixed metric |
| Folders: `00_Zeit`, `01_Bank`, `Berichtsmonat`, `Datenherkunft`, `Hierarchien`, `Rechtskreis` | Schema Objects subtree | Useful for folder-rendering i18n checks |

**Caveat:** The underlying warehouse table for `SGB-Trägerschaft` (`public.vd_dwh_traegerschaft_sgb`) does NOT exist, so running the report produces a SQL error. The report **saves and displays metadata correctly** (so the browse panel / Report Filter labels render the non-ASCII characters) but cannot return rows. For element-list non-ASCII fixtures, additional schema-level inspection is needed.

```javascript
// Detection recipe: scan FolderObjectBrowser for non-ASCII names
const items = Array.from(document.querySelectorAll('a, span'))
  .filter(e => e.closest('[id*=Object]') || e.closest('[id*=Folder]'));
const nonAscii = [...new Set(
  items.map(e => e.textContent.trim())
       .filter(t => t.length > 0 && t.length < 60 && /[^\x00-\x7F]/.test(t))
)];
// Returns: ['SGB-Träger', 'SGB-Trägerschaft', 'Unterbeschäftigung_AST', 'Hierarchien', ...]
```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
````

- [ ] **Step 3.2: Verify the new file**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/tutorial-i18n-fixtures.md
```

Expected: line count between 22 and 30.

- [ ] **Step 3.3: Trim the source section in `report-authoring.md`**

The OOB block runs from `## OOB non-ASCII attribute fixtures in Tutorial` through the closing line of the detection-recipe JavaScript block (`// Returns: ['SGB-Träger', ...]`). It is immediately followed by `## Capture anything new`.

Use Edit with:
- `old_string` = the full block from `## OOB non-ASCII attribute fixtures in Tutorial` through the closing `` ``` `` of the detection-recipe code block.
- `new_string`:

```markdown
## OOB non-ASCII fixtures in Tutorial

Tutorial ships German-named attributes and folders usable for i18n / non-ASCII display tests without authoring new fixtures.

> **See [`./tutorial-i18n-fixtures.md`](./tutorial-i18n-fixtures.md)** — fixture catalog, SQL caveat, detection recipe.
```

- [ ] **Step 3.4: Verify the trim**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "SGB-Tr" skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "tutorial-i18n-fixtures.md" skills/strategy-test/domain-skills/bi-web/report-authoring.md
```

Expected:
- Line count between 195 and 210
- `SGB-Tr` count = 0 (entirely moved out)
- `tutorial-i18n-fixtures.md` count >= 1

- [ ] **Step 3.5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/tutorial-i18n-fixtures.md \
        skills/strategy-test/domain-skills/bi-web/report-authoring.md
git commit -m "docs(strategy-test): peel Tutorial i18n fixtures into tutorial-i18n-fixtures.md"
```

---

## Task 4: Update `report-authoring.md` Related line and confirm kernel under 200 lines

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/report-authoring.md` (line 2 `**Related:**`)

- [ ] **Step 4.1: Update the Related line**

Read line 2 of `report-authoring.md`. It currently reads:

```markdown
**Related:** [./README.md](./README.md), [./prompt-authoring.md](./prompt-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)
```

Use Edit to replace with:

```markdown
**Related:** [./README.md](./README.md), [./prompt-authoring.md](./prompt-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [./report-save.md](./report-save.md), [./report-fixture-limits.md](./report-fixture-limits.md), [./tutorial-i18n-fixtures.md](./tutorial-i18n-fixtures.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)
```

- [ ] **Step 4.2: Verify the kernel is under 200 lines and all three pointers exist**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md
grep -c "report-save.md\|report-fixture-limits.md\|tutorial-i18n-fixtures.md" \
  skills/strategy-test/domain-skills/bi-web/report-authoring.md
```

Expected:
- Line count between 195 and 200 (**MUST be < 200**)
- Pointer count >= 6 (each new file is referenced in Related + in its pointer stub)

If line count is >= 200, STOP and investigate — the kernel still has content that should have been peeled.

- [ ] **Step 4.3: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/report-authoring.md
git commit -m "docs(strategy-test): wire report-authoring.md Related to the new peeled files"
```

---

## Task 5: Create `dashboard-viz.md` and trim the Viz Gallery + Bind sections

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/dashboard-viz.md`
- Modify: `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` (replace L167–240 block — two consecutive sections)

- [ ] **Step 5.1: Write `dashboard-viz.md` with the peeled content**

Write the following file:

````markdown
**Purpose:** Add visualizations to a BI Web dashboard canvas (Viz Gallery flow) and bind data to the active viz. Canvas Insert toolbar mechanics, real-mouse coords for gallery picks, double-click binding, and the VIUnitList re-find rule.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./dashboard-save.md](./dashboard-save.md), [./filter-panel.md](./filter-panel.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Add visualizations to the canvas

The top File / Insert / Format / Share / View / Help bar's **"Insert"** entry only exposes `Browse Objects… / Add Data` — it does NOT add a visualization. The canvas Insert toolbar (id e.g. `mstr37`) holds the real `insertVI` (Visualization), `insertFlt` (Filter), `insertText`, `insertShapes`, `insertPanelStack`, `insertInfoWindow` items.

The first visualization is auto-created (empty Grid). Add additional vizes via the canvas toolbar's Visualization entry — but the item's own `fn` errors with "Cannot read properties of undefined (reading 'openVizGallery')" because `this` is wrong. Call the method on the toolbar widget directly:

```javascript
// 1) Open the Viz Gallery popup (id e.g. mstr123 — reused per session)
const toolbar = window.mstrmojo.all['mstr37'];        // canvas insert toolbar
toolbar.openVizGallery(toolbar.items[9]);             // items[9] = "Visualization"
// Gallery shows categories: Grid / KPI / Bar / Line / Pie / Map / More / Custom
```

```bash
# 2) Click a category (e.g. Bar) via real mouse coords — captureDomEvent on .category.<Name> no-ops
playwright-cli --raw eval "() => {
  const c = document.querySelector('.category.Bar');
  const r = c.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup

# 3) Click the variant tile (real mouse) — known data-vizname classes:
#    Bar      → .item.ic-VerticalBarChart, .item.ic-HorizontalBarChart, .item.ic-VerticalClusteredBarChart
#    KPI      → .item.ic-KPICardVisualizationStyle, .item.ic-MultiMetricKPI, .item.ic-ComparisonKPI, .item.ic-Gauge
#    Grid/Line/Pie/Map — capture on first encounter
playwright-cli --raw eval "() => {
  const v = document.querySelector('.item.ic-VerticalBarChart');
  const r = v.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup
```

A new VIBox appears next to the existing one. Repeat the gallery flow for each additional viz. The VIBox `selected` class indicates the currently-active viz — verify via:

```javascript
Array.from(document.querySelectorAll('.mstrmojo-VIBox')).map(b => ({ id: b.id, selected: b.className.toString().includes('selected') }));
```

## Bind data to the active viz (double-click attributes / metrics)

Double-click an item in the Datasets panel to add it to the **active** viz (the one with `selected` class). For non-active vizes, click the viz first (real mouse) so it gets selected — then dblclick.

```bash
# Activate Viz N
playwright-cli --raw eval "() => {
  const w = window.mstrmojo.all['<vizBoxId>']; const r = w.domNode.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + 50) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup

# Verify the right Editor panel header now reads 'Visualization N'.
# Then dblclick a unique-text item:
playwright-cli dblclick "text=Profit1"
```

> **dblclick failure note:** `playwright-cli dblclick "text=Revenue"` errored on this run because "Revenue" matched multiple visible elements (column header + dataset panel + grid cell). Use a unique-text item (e.g. `Profit1`, `Cost`) or fall back to `captureDomEvent('dblclick', ...)` on the dataset widget. Two consecutive `mousedown / mouseup` pairs at the dataset coords do NOT count as a dblclick — the framework requires a real `dblclick` event.

> **Dataset item names use non-breaking space (`\xA0`), not regular space.** `e.textContent.trim() === 'Call Center'` returns `false` — normalize before comparing: `const norm = (s) => s.replace(/\xA0/g, ' ').trim()`. Also affects Save As `<select>` option breadcrumb text.

> **Re-find the VIUnitList widget between binds** — the dataset-panel `mstrmojo-VIUnitList` widget is destroyed and recreated after each successful `doubleClickItem`; reusing the stale id throws inside `submitUndoRedoUpdates → handleError`. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule". Re-locate by `cssClass.includes('VIUnitList')` + item-name check between binds:
>
> ```javascript
> () => {
>   const lists = Object.values(window.mstrmojo.all)
>     .filter(w => w?.cssClass?.includes('VIUnitList') && w.domNode?.offsetHeight > 0);
>   // Pick the list that still contains the next item to bind:
>   return lists.find(l =>
>     Array.from(l.domNode.querySelectorAll('.item.unit'))
>       .map(e => e.textContent.trim())
>       .includes('<nextItemName>'));
> }
> ```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
````

- [ ] **Step 5.2: Verify the new file**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-viz.md
```

Expected: line count between 75 and 90.

- [ ] **Step 5.3: Trim the two source sections in `dashboard-authoring.md`**

The block runs from `## Add visualizations to the canvas` (L167) through the closing `` > ``` `` of the VIUnitList re-find blockquote (L240). It is immediately followed by `## Save flow`.

Use Edit with:
- `old_string` = the full block from `## Add visualizations to the canvas` through the closing `> ```` of the VIUnitList re-find blockquote. The closing line is the `` > ``` `` immediately before the blank line preceding `## Save flow`.
- `new_string`:

```markdown
## Add visualizations and bind data

The canvas Insert toolbar (not the top-bar File / Insert menu) holds `insertVI`. Visualization gallery selection and active-viz binding both require real-mouse coords — captureDomEvent no-ops in several places.

> **See [`./dashboard-viz.md`](./dashboard-viz.md)** — Viz Gallery flow, real-mouse mechanics, active-viz binding, and the VIUnitList re-find rule.
```

- [ ] **Step 5.4: Verify the trim**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c "openVizGallery\|VIUnitList" skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c "dashboard-viz.md" skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected:
- Line count between 175 and 185
- `openVizGallery` / `VIUnitList` combined count = 0 (entirely moved out)
- `dashboard-viz.md` count >= 1

- [ ] **Step 5.5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/dashboard-viz.md \
        skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
git commit -m "docs(strategy-test): peel BI Web viz gallery + binding into dashboard-viz.md"
```

---

## Task 6: Create `derived-attribute-editor.md` and trim the derived-attribute section

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/derived-attribute-editor.md`
- Modify: `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` (replace § 26.06 derived attribute block)

- [ ] **Step 6.1: Write `derived-attribute-editor.md` with the peeled content**

Write the following file:

````markdown
**Purpose:** Bake a derived attribute INTO a BI Web 26.06 dashboard (not a Personal View) using the inline Formula Editor (mstrDAE). Type-into-formula recipe, the `@` form-picker for `Region@ID` disambiguation, and the dashboard-save hand-off.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./personal-views.md](./personal-views.md), [./dashboard-save.md](./dashboard-save.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Bake a derived attribute into the dashboard (BI Web 26.06)

BI Web 26.06 dashboard authoring: baking a derived attribute INTO the dashboard (not a Personal View) uses the same RMC → 'Create Attribute...' entry point on a dataset attribute, but you finalize with File → Save (not File → Create Personal View...). The dashboard-baked derived attribute persists for every user. On this build the 'Attribute Editor' is the inline Formula Editor (mstrDAE / cssClass 'mstrmojo-DAEditor mstrmojo-MetricIDE-editor inline') with: Attribute Name input (#mstrXXXX with value 'New attribute'), ID form, Validate / Save / Cancel — there is NO Objects tree inside the dialog. Dropping Region from the dashboard Datasets panel into the formula textbox via dblclick captureDomEvent or via VIUnitList does NOT inject the token; the editor's formula is populated by FOCUSING the contenteditable formula DIV and TYPING the attribute name (e.g. 'Region'), which opens an inline mstrmojo-suggest-list with the matching attribute. captureDomEvent('click', …) on the .mstrmojo-suggest-text item commits 'Region' as a token. Validation fails because Region alone is ambiguous — type a literal '@' to re-trigger the suggest-list, this time showing ID / DESC; captureDomEvent click on ID produces a valid 'Region@ID' token. After Save, the new derived attribute (named via the Attribute Name input, e.g. 'Coastal') appears in the dataset panel. File → Save then opens the BI Web 26.06 HTML save form (oeFolderID select + saveAsReportName input + OK submit with dynamic name) — navigate by GUID since duplicate folder labels can hang playwright select. After OK the page shows 'Dashboard Saved' with 'Run newly saved dashboard'.

```text
// 1. Open New Dashboard editor (evt=3187). Bind BaseReport. Add Region+Revenue to grid via dblclick.
// 2. Insert canvas Element/Value Filter on Region (.item.mb.insertFlt → menu .item.insertFlt). Drag Region into dropMsg. Link with fb.setTargets([vizKey]).
// 3. Right-click Region in Datasets panel (mousedown right / mouseup right). Find the visible mstrmojo-ui-Menu and click 'Create Attribute...' via captureDomEvent.
// 4. The inline Formula Editor (mstrDAE) opens. Fill Attribute Name via playwright-cli fill '#<idOfName>' 'Coastal' (the mstrmojo widget _set_value did NOT update the DOM here).
// 5. Click into the contenteditable formula DIV (mousemove→mousedown→mouseup on its centre coords). Type 'Region'. A mstrmojo-suggest-list shows the attribute name; captureDomEvent click on .mstrmojo-suggest-text commits the token but leaves it INVALID.
// 6. Type '@' after the token. Suggest-list re-opens with ID / DESC items. captureDomEvent click on the 'ID' item → token becomes 'Region@ID' (no .invalid class).
// 7. Click Validate then Save inside the editor via captureDomEvent on each label. Editor closes; the new attribute appears in the dataset panel.
// 8. Clear .mstrmojo-VIDND-mask, click File menu → Save (not Save As...). HTML Save form loads.
// 9. fill input[name=saveAsReportName]; set select[name=oeFolderID].value to folder GUID + dispatchEvent('change'); click input[type=submit][value=OK] by its dynamic name (read .name first).
// 10. 'Run newly saved dashboard' navigates to the live document; verify by browsing the destination folder (evt=2001&folderID=<GUID>) and reading the documentID from the DSH link href (evt=3140&documentID=...).
```

Why: The prior finding on PV_AddDerivedElement described 'dblclick Region in the dialog's Objects panel' which suggested a separate Objects panel inside the dialog. On this 26.06 inline Formula Editor (mstrDAE) there is no Objects panel — the dataset panel sits outside the editor and dblclicking Region there does NOT inject into the formula. The correct mechanic is TYPE into the focused formula textbox; the suggest-list pops up automatically. The form-picker (ID/DESC) is triggered separately by typing literal '@' after a committed token — not by clicking the token. Without this distinction the editor cannot be driven via captureDomEvent alone, and saving from an invalid Region token throws server-side validation.
Evidence: <run-id> DSH_WithDerivedElement

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
````

- [ ] **Step 6.2: Verify the new file**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/derived-attribute-editor.md
```

Expected: line count between 22 and 32.

- [ ] **Step 6.3: Trim the source section in `dashboard-authoring.md`**

The derived-attribute block runs from `## BI Web 26.06 dashboard authoring:` (L31) through the `Evidence: <run-id> DSH_WithDerivedElement` line (L47). It is immediately followed by a blank line and then `## To rename a selector widget on a BI Web dashboard:`.

Use Edit with:
- `old_string` = the full block from `## BI Web 26.06 dashboard authoring: baking a derived attribute INTO the dashboard` through `Evidence: <run-id> DSH_WithDerivedElement`.
- `new_string`:

```markdown
## Bake a derived attribute into the dashboard (26.06)

Dashboard-baked derived attributes use the same `Create Attribute…` entry point as Personal-View-scoped ones, but finalize via File → Save instead of File → Create Personal View. The 26.06 inline Formula Editor has no Objects tree — formula tokens are populated by typing.

> **See [`./derived-attribute-editor.md`](./derived-attribute-editor.md)** — Formula Editor mechanics, the type-into-formula recipe, and the `@` form-picker for `Region@ID` disambiguation.
```

- [ ] **Step 6.4: Verify the trim**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c "mstrDAE\|Region@ID\|DSH_WithDerivedElement" skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c "derived-attribute-editor.md" skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected:
- Line count between 165 and 175
- `mstrDAE` / `Region@ID` / `DSH_WithDerivedElement` combined count = 0
- `derived-attribute-editor.md` count >= 1

- [ ] **Step 6.5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/derived-attribute-editor.md \
        skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
git commit -m "docs(strategy-test): peel derived-attribute editor into derived-attribute-editor.md"
```

---

## Task 7: Update `dashboard-authoring.md` Related line and confirm kernel under 200 lines

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` (line 2 `**Related:**`)

- [ ] **Step 7.1: Update the Related line**

Read line 2 of `dashboard-authoring.md`. It currently reads:

```markdown
**Related:** [./README.md](./README.md), [./filter-panel.md](./filter-panel.md), [./object-browser.md](./object-browser.md), [./report-authoring.md](./report-authoring.md), [./personal-views.md](./personal-views.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [./dashboard-save.md](./dashboard-save.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
```

Use Edit to replace with the same line plus `./dashboard-viz.md` and `./derived-attribute-editor.md` inserted after `./dashboard-save.md`:

```markdown
**Related:** [./README.md](./README.md), [./filter-panel.md](./filter-panel.md), [./object-browser.md](./object-browser.md), [./report-authoring.md](./report-authoring.md), [./personal-views.md](./personal-views.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [./dashboard-save.md](./dashboard-save.md), [./dashboard-viz.md](./dashboard-viz.md), [./derived-attribute-editor.md](./derived-attribute-editor.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
```

- [ ] **Step 7.2: Verify the kernel is under 200 lines**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c "dashboard-viz.md\|derived-attribute-editor.md" \
  skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected:
- Line count between 165 and 180 (**MUST be < 200**)
- Pointer count >= 4 (each new file is referenced in Related + its pointer stub)

If line count is >= 200, STOP and investigate.

- [ ] **Step 7.3: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
git commit -m "docs(strategy-test): wire dashboard-authoring.md Related to dashboard-viz + derived-attribute"
```

---

## Task 8: Update `bi-web/README.md` topic list

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/README.md` (topic file list around lines 45–52)

- [ ] **Step 8.1: Append five new topic entries**

Read `bi-web/README.md`. Find the topic list block ending with the line for `personal-views.md`. Use Edit to add five new entries immediately AFTER the `personal-views.md` line and BEFORE the blockquote that begins `> For operating on existing canvas controls`.

Insert the following block (preserving the surrounding blank line structure):

```markdown
- [report-save.md](report-save.md) — Save a Design Mode report via the `force-save-as` feature flip; Save As dialog two-OK-button gotcha
- [report-fixture-limits.md](report-fixture-limits.md) — Fixtures BI Web Design Mode cannot author (User Hierarchy, locked-element-list, per-user ACL); zero-attribute hierarchy verification recipe
- [tutorial-i18n-fixtures.md](tutorial-i18n-fixtures.md) — OOB non-ASCII attribute/folder fixtures shipped in Tutorial (`SGB-Trägerschaft`, `Unterbeschäftigung_AST`, German folders) for i18n display tests
- [dashboard-viz.md](dashboard-viz.md) — Add visualizations via canvas Insert toolbar (Viz Gallery flow, real-mouse coords); bind data via dblclick + VIUnitList re-find rule
- [derived-attribute-editor.md](derived-attribute-editor.md) — Bake a derived attribute into a 26.06 dashboard via the inline Formula Editor; type-into-formula + `@` form-picker for `Region@ID`
```

- [ ] **Step 8.2: Verify the topic list**

Run:
```bash
grep -c "^- \[" skills/strategy-test/domain-skills/bi-web/README.md
grep "report-save.md\|report-fixture-limits.md\|tutorial-i18n-fixtures.md\|dashboard-viz.md\|derived-attribute-editor.md" \
  skills/strategy-test/domain-skills/bi-web/README.md
```

Expected:
- Topic-bullet count = 13 (was 8 — the original 8 sibling files plus 5 new)
- All 5 new file names appear

- [ ] **Step 8.3: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/README.md
git commit -m "docs(strategy-test): list new bi-web peeled files in topic README"
```

---

## Task 9: Update `SKILL.md` topic map

**Files:**
- Modify: `skills/strategy-test/SKILL.md` (lines around 82 + 99 — the BI Web kernel descriptions; insert new entries below each)

- [ ] **Step 9.1: Read the current topic-map block**

Run:
```bash
sed -n '95,110p' skills/strategy-test/SKILL.md
```

This locates the BI Web region of the Topic Map. Note the existing `report-authoring.md` and `dashboard-authoring.md` description lines and the surrounding sibling entries (so the new entries match style).

- [ ] **Step 9.2: Trim the kernel description for `report-authoring.md`**

The current line 99 reads (approximately — verify in your read):

```markdown
- [domain-skills/bi-web/report-authoring.md](domain-skills/bi-web/report-authoring.md) — create BI Web report in Design Mode, add metrics/attributes/user-hierarchies (single, multi-hierarchy, same-hierarchy duplicate), add prompt to filter, force-save-as flow, plus fixture limits (no User Hierarchy / locked-attribute / per-user ACL authoring from BI Web — Workstation-only)
```

Use Edit to replace with:

```markdown
- [domain-skills/bi-web/report-authoring.md](domain-skills/bi-web/report-authoring.md) — create BI Web report in Design Mode, add metrics/attributes/user-hierarchies (single, multi-hierarchy, same-hierarchy duplicate), add prompt to filter
- [domain-skills/bi-web/report-save.md](domain-skills/bi-web/report-save.md) — force-save-as flip + Save As dialog mechanic + two-OK-button gotcha for Design Mode reports
- [domain-skills/bi-web/report-fixture-limits.md](domain-skills/bi-web/report-fixture-limits.md) — fixtures BI Web Design Mode cannot author (User Hierarchy, locked-element-list, per-user ACL); zero-attribute hierarchy verification recipe
- [domain-skills/bi-web/tutorial-i18n-fixtures.md](domain-skills/bi-web/tutorial-i18n-fixtures.md) — OOB non-ASCII attribute/folder fixtures shipped in Tutorial for i18n display tests
```

- [ ] **Step 9.3: Trim the kernel description for `dashboard-authoring.md` and add new entries**

The `dashboard-authoring.md` entry in `SKILL.md` is the line(s) describing the dashboard kernel (locate via `grep -n "bi-web/dashboard-authoring.md" skills/strategy-test/SKILL.md`). Add two new entries immediately after it:

```markdown
- [domain-skills/bi-web/dashboard-viz.md](domain-skills/bi-web/dashboard-viz.md) — canvas Insert toolbar visualization gallery + active-viz double-click binding + VIUnitList re-find rule
- [domain-skills/bi-web/derived-attribute-editor.md](domain-skills/bi-web/derived-attribute-editor.md) — bake a derived attribute into a 26.06 dashboard via the inline Formula Editor (type-into-formula + `@` form-picker)
```

Keep the existing `dashboard-authoring.md` description text — it already focuses on lifecycle; no trim needed unless it mentions viz gallery or derived attributes explicitly. If it does, trim the viz/derived parts and route those to the new entries.

- [ ] **Step 9.4: Verify**

Run:
```bash
grep -c "bi-web/report-save.md\|bi-web/report-fixture-limits.md\|bi-web/tutorial-i18n-fixtures.md\|bi-web/dashboard-viz.md\|bi-web/derived-attribute-editor.md" \
  skills/strategy-test/SKILL.md
```

Expected: count = 5 (each new file listed once in the topic map).

- [ ] **Step 9.5: Commit**

```bash
git add skills/strategy-test/SKILL.md
git commit -m "docs(strategy-test): add new bi-web peeled files to SKILL.md topic map"
```

---

## Task 10: Cross-link `personal-views.md` to `derived-attribute-editor.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/personal-views.md` (header `**Related:**` line)

- [ ] **Step 10.1: Add the cross-link**

Read line 2 of `personal-views.md` (the `**Related:**` line). Use Edit to insert `[./derived-attribute-editor.md](./derived-attribute-editor.md)` into the comma-separated list, immediately after `[./dashboard-authoring.md](./dashboard-authoring.md)`. Example transformation:

Before:
```markdown
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./document-authoring.md](./document-authoring.md), ...
```

After:
```markdown
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./derived-attribute-editor.md](./derived-attribute-editor.md), [./document-authoring.md](./document-authoring.md), ...
```

Keep the rest of the line unchanged.

- [ ] **Step 10.2: Verify**

Run:
```bash
grep "derived-attribute-editor.md" skills/strategy-test/domain-skills/bi-web/personal-views.md
```

Expected: at least one hit (in the Related line).

- [ ] **Step 10.3: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/personal-views.md
git commit -m "docs(strategy-test): cross-link personal-views.md to derived-attribute-editor.md"
```

---

## Task 11: Final verification pass

No new files or edits — just verification commands. If any fail, fix inline and amend the appropriate commit (or add a new fixup commit).

- [ ] **Step 11.1: Both kernels are under 200 lines**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/report-authoring.md \
      skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```

Expected: both numbers `< 200`.

- [ ] **Step 11.2: All five new files exist with the standard header shape**

Run:
```bash
for f in report-save report-fixture-limits tutorial-i18n-fixtures dashboard-viz derived-attribute-editor; do
  echo "--- $f.md ---"
  head -2 "skills/strategy-test/domain-skills/bi-web/$f.md"
done
```

Expected (for each file):
- Line 1 starts with `**Purpose:**`
- Line 2 starts with `**Related:**`

- [ ] **Step 11.3: No content was lost — peeled markers exist in exactly one place**

Run:
```bash
# Each of these substrings should now appear in EXACTLY ONE file under bi-web/:
for term in "force-save-as" "Fixture limitations — what" "SGB-Trägerschaft" "openVizGallery" "mstrDAE"; do
  echo "--- $term ---"
  grep -rln "$term" skills/strategy-test/domain-skills/bi-web/ | sort -u
done
```

Expected — each term shows the single file it now lives in:
- `force-save-as` → `report-save.md` (the kernel's pointer-stub uses the same substring inside `force-save-as` feature flip text — if it appears in both, that's expected, but the original mechanic body lives only in `report-save.md`)
- `Fixture limitations — what` → `report-fixture-limits.md` only
- `SGB-Trägerschaft` → `tutorial-i18n-fixtures.md` only
- `openVizGallery` → `dashboard-viz.md` only
- `mstrDAE` → `derived-attribute-editor.md` only

- [ ] **Step 11.4: All five new files are listed in `bi-web/README.md`**

Run:
```bash
for f in report-save report-fixture-limits tutorial-i18n-fixtures dashboard-viz derived-attribute-editor; do
  grep -q "$f.md" skills/strategy-test/domain-skills/bi-web/README.md && echo "OK: $f" || echo "MISSING: $f"
done
```

Expected: 5 lines, all `OK:`.

- [ ] **Step 11.5: All five new files are listed in `SKILL.md`**

Run:
```bash
for f in report-save report-fixture-limits tutorial-i18n-fixtures dashboard-viz derived-attribute-editor; do
  grep -q "bi-web/$f.md" skills/strategy-test/SKILL.md && echo "OK: $f" || echo "MISSING: $f"
done
```

Expected: 5 lines, all `OK:`.

- [ ] **Step 11.6: No stale anchor references from other docs**

Run:
```bash
# Check that no file references the kernels with anchors that no longer exist.
# The peeled section headings were:
#   "## Save report (Save As) — force-save-as flip"
#   "## Fixture limitations — what BI Web Design Mode cannot author"
#   "## OOB non-ASCII attribute fixtures in Tutorial"
#   "## Add visualizations to the canvas"
#   "## Bind data to the active viz"
#   "## BI Web 26.06 dashboard authoring:"
# After the split, those exact heading texts only live in the new files.
grep -rn "report-authoring.md#save-report-save-as--force-save-as-flip\|report-authoring.md#fixture-limitations\|report-authoring.md#oob-non-ascii\|dashboard-authoring.md#add-visualizations-to-the-canvas\|dashboard-authoring.md#bind-data-to-the-active-viz\|dashboard-authoring.md#bi-web-26-06" \
  skills/strategy-test/ 2>/dev/null
```

Expected: no output (no stale anchored cross-links).

- [ ] **Step 11.7: Read each new file end-to-end for self-containment**

Use Read on each of the five new files. Check that:
- The opening Purpose line is self-explanatory without context from the kernel.
- All cross-links resolve (siblings exist in `bi-web/`, `_shared/`, or `interaction-skills/`).
- The `## Capture anything new` footer is present.

No automated assertion here — this is a manual read-through.

- [ ] **Step 11.8: Final commit log review**

Run:
```bash
git log --oneline -15
```

Expected: 10 new commits (one per Task 1–10) on top of the prior `docs: design spec for bi-web report/dashboard authoring split` commit. Each commit message follows the `docs(strategy-test): ...` style.

If any earlier task needs a follow-up tweak, add a new `docs(strategy-test): fix ...` commit rather than amending — easier to review.

---

## Done criteria

- `wc -l` on both kernels reports < 200 lines.
- All 5 new files exist with consistent Purpose/Related/footer headers.
- `bi-web/README.md`, `SKILL.md`, and `personal-views.md` reference the new files.
- `git log` shows 10 atomic peel/wire/link commits on top of the spec commit.
- Step 11.6 grep shows no stale anchored cross-links.

## Out of scope (per spec)

- Cross-surface promotion to `_shared/` (deferred until a Library/Workstation counterpart finding appears).
- Splitting other large files in the folder (`filter-panel.md` 203 lines, `personal-views.md` 190).
- Content rewrites or copy-editing.
- Subfolder reorganization.
