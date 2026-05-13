# Dashboard-authoring Refactor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull the cross-surface visualization catalog into `domain-skills/_shared/`, split BI Web Save mechanics into a dedicated file, and slim both `dashboard-authoring.md` files under 200 lines.

**Architecture:** Documentation-only refactor inside `skills/strategy-test/`. Two new files (`_shared/visualization-catalog.md`, `bi-web/dashboard-save.md`) absorb content extracted from the two `dashboard-authoring.md` files. Cross-link blocks at the top of each surface file point at the shared catalog and (for BI Web) at the save file. Task order keeps every intermediate commit linkable: new shared content lands first, then surface files lose their now-duplicated text.

**Tech Stack:** Markdown only. No runtime code changes. Verification by `wc -l` + `grep` (no test runner). Node/`topicMap.mjs` classifier already routes `_shared/...` → "By cross-surface rule" and `bi-web/<file>` → "By UI mechanic", so no code change is needed.

**Reference spec:** [docs/superpowers/specs/2026-05-13-dashboard-authoring-refactor-design.md](../specs/2026-05-13-dashboard-authoring-refactor-design.md). Read it before starting.

---

## File Structure

**Files created:**
- `skills/strategy-test/domain-skills/_shared/visualization-catalog.md` — cross-surface viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule
- `skills/strategy-test/domain-skills/bi-web/dashboard-save.md` — VIDND-mask clear + 26.06 HTML Save As form

**Files modified:**
- `skills/strategy-test/domain-skills/library/dashboard-authoring.md` — remove viz inventory + data slots + redundant bind preamble; cross-link to shared catalog
- `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md` — remove the save section (moved); shrink bind preamble; cross-link to save file and shared catalog
- `skills/strategy-test/domain-skills/_shared/README.md` — list the new shared file
- `skills/strategy-test/domain-skills/bi-web/README.md` — add `dashboard-save.md` to topic list
- `skills/strategy-test/domain-skills/library/README.md` — drop "(full sub-type inventory)" claim from `dashboard-authoring.md` description; add shared cross-link
- `skills/strategy-test/SKILL.md` — Topic Map: add `visualization-catalog.md` under "By cross-surface rule", add `bi-web/dashboard-save.md` under "By surface", update Library `dashboard-authoring.md` description

**Single responsibility per file** (after this plan completes):

| File | Responsibility |
|---|---|
| `_shared/visualization-catalog.md` | Viz-type catalog + per-type data slots + cross-surface bind rule |
| `bi-web/dashboard-save.md` | BI Web Save mechanics: VIDND-mask + 26.06 HTML form |
| `bi-web/dashboard-authoring.md` | BI Web dashboard lifecycle minus save: create, add/remove datasets, viz, bind data |
| `library/dashboard-authoring.md` | Library dashboard lifecycle: create, dataset, pages, viz, add data, Save As |

---

## Sequencing rationale

Tasks land in this order so every intermediate commit is link-valid:

1. **Create `_shared/visualization-catalog.md`** first — surface files still contain the inventory + data-slot blocks, so the cross-links the shared file emits remain pointing at real headings. No outbound links break.
2. **Create `bi-web/dashboard-save.md`** — content is temporarily duplicated in `bi-web/dashboard-authoring.md` for one commit. No links break.
3. **Slim `library/dashboard-authoring.md`** — `_shared/visualization-catalog.md` already exists, so the new cross-link resolves.
4. **Slim `bi-web/dashboard-authoring.md`** — both `dashboard-save.md` and `visualization-catalog.md` already exist; the slim removes the now-duplicated save content.
5. **Index updates** — `_shared/README.md`, `bi-web/README.md`, `library/README.md`, `SKILL.md`.
6. **Final verification** — line counts, grep audits, dead-link scan.

---

## Task 1: Create `_shared/visualization-catalog.md`

**Files:**
- Create: `skills/strategy-test/domain-skills/_shared/visualization-catalog.md`

- [ ] **Step 1: Verify the file does not already exist**

Run: `test ! -e skills/strategy-test/domain-skills/_shared/visualization-catalog.md && echo OK`
Expected output: `OK`

- [ ] **Step 2: Write the file**

Create `skills/strategy-test/domain-skills/_shared/visualization-catalog.md` with this exact content:

````markdown
**Purpose:** The cross-surface visualization catalog — type taxonomy, per-type data slots, and the "double-click to bind + re-find between binds" rule. Applies to BOTH BI Web (mstrmojo Viz Gallery) and Library (`Change Visualization...` dialog) — surface-specific selectors live in `dashboard-authoring.md`.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md)

## Visualization type inventory

Every dashboard supports the same visualization catalog. The surface differs only in *how* the picker opens (Library: `Change Visualization...` dialog with tabs; BI Web: canvas Viz Gallery with category tiles); the types themselves are server-side and identical.

| Tab/Category | Sub-types |
|-----|-----------|
| Grid | Grid, Compound Grid, Grid (Modern) |
| KPI | Iconic KPI, KPI, Multi-Metric KPI, Comparison KPI |
| Bar | Vertical Bar Chart, Horizontal Bar Chart, Vertical Clustered Bar Chart, Horizontal Clustered Bar Chart, Vertical Stacked Bar Chart, Horizontal Stacked Bar Chart, Vertical Percent Bar Chart, Horizontal Percent Bar Chart, Synchronized Axis Bar Chart, Matrix Bar Chart |
| Line | Line Chart, Dual Axis Line Chart, Stacked Area Chart, Absolute Area Chart, Combo Chart |
| Pie | Pie Chart |
| Map | (first available) |
| More | Waterfall, Heat Map, Bubble Chart, Histogram, Box Plot, Network, Sankey Diagram, Time Series |
| Custom | Binary Grid, D3 WordCloud, Demo Bitcoin Visualization, DemoPlugin, Google Timeline, Bar chart with D3js, Sequences Sunburst |

## Per-type data slots

What attributes/metrics each visualization needs. Apply this before double-clicking dataset items.

- **Grid / Modern Grid** — Rows/Columns (attributes) + Metrics. Standard dual-axis layout.
- **Bar / Line / Pie** — Category (attribute) + Value (metric).
- **KPI** — Metric only; attribute not required. Renders as large number.
- **Time Series** — `Time Attribute | Open | Close | Lowest | Highest | Volume`. Bind the date attribute to Time Attribute; metric to Open.
- **Map** — Geography attribute + metric (size or color).

## Binding rule: double-click + re-find between binds

In both surfaces, the recipe to add data to a visualization is identical in shape:

1. Make the target viz **active** (real-mouse click; verify by `selected` class / Editor panel header).
2. Double-click an attribute/metric in the Datasets panel — the item binds to the viz's default slot.
3. **Between binds, the dataset-panel widget/refs are destroyed and recreated.** Reusing the previous reference throws (`Invalid state.`, `submitUndoRedoUpdates → handleError`, or a stale-snapshot ref error).
4. Re-snapshot (Library) / re-find by `cssClass.includes('VIUnitList')` (BI Web) before the next bind.

The surface-specific code lives in:
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md) § "Bind data to the active viz"
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md) § "Add data to a visualization"

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md)
````

- [ ] **Step 3: Verify line count and section headers**

Run:
```bash
wc -l skills/strategy-test/domain-skills/_shared/visualization-catalog.md
grep -c '^## ' skills/strategy-test/domain-skills/_shared/visualization-catalog.md
```
Expected: line count between 40 and 55; `^## ` count = 4 (`Visualization type inventory`, `Per-type data slots`, `Binding rule: ...`, `Used by`).

- [ ] **Step 4: Verify cross-links resolve**

Run:
```bash
for rel in ./README.md ../bi-web/dashboard-authoring.md ../library/dashboard-authoring.md; do
  test -e "skills/strategy-test/domain-skills/_shared/$rel" && echo "OK $rel" || echo "MISSING $rel"
done
```
Expected: three `OK` lines.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/domain-skills/_shared/visualization-catalog.md
git commit -m "docs(strategy-test): add _shared/visualization-catalog.md (viz types + data slots + bind rule)"
```

---

## Task 2: Create `bi-web/dashboard-save.md`

**Files:**
- Create: `skills/strategy-test/domain-skills/bi-web/dashboard-save.md`

- [ ] **Step 1: Verify the file does not already exist**

Run: `test ! -e skills/strategy-test/domain-skills/bi-web/dashboard-save.md && echo OK`
Expected output: `OK`

- [ ] **Step 2: Write the file**

Create `skills/strategy-test/domain-skills/bi-web/dashboard-save.md` with this exact content (this is the verbatim BI Web Save section lifted from `dashboard-authoring.md` lines 197–254, plus a new top-matter block):

````markdown
**Purpose:** BI Web dashboard *save* mechanics — clearing the VIDND mask after selector commits, and driving the 26.06 HTML Save As form (which replaces the older mstrmojo Save As dialog). For Library Save As mechanics, see [`../library/dashboard-authoring.md`](../library/dashboard-authoring.md) § "Save As to a specific folder".
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [./filter-panel.md](./filter-panel.md), [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md)

## Clear the VIDND mask first

After completing Step 4 of selector creation (Select Target → commit), `.mstrmojo-VIDND-mask` overlays linger with `display: block` and intercept pointer events on the menubar. `playwright-cli click "text=File"` then retries with `<div class="mstrmojo-VIDND-mask masked"></div> intercepts pointer events`. Pressing Escape does NOT clear them.

```bash
playwright-cli --raw eval "() => {
  Array.from(document.querySelectorAll('.mstrmojo-VIDND-mask')).filter(m => m.offsetHeight > 0).forEach(m => m.style.display = 'none');
  return 'masks cleared';
}"
playwright-cli click "text=File" && playwright-cli click "text=Save As..."
```

The Save As dialog defaults to `My Reports`. Switch to `Shared Reports` via the location combobox, then double-click into the target folder. The OK button has no stable ref — read it from `playwright-cli snapshot` (e.g. `e91`) right before clicking; bare `text=OK` finds nothing because the button uses a `<button>` element wrapping a `<generic>` text node.

## Save As page on 26.06 — full HTML form, NOT a mstrmojo dialog

On 26.06 (tec-l-1183620), `File > Save As…` does NOT open an in-canvas mstrmojo dialog. The dashboard editor navigates to a separate page (title: `Save Dashboard. Strategy`, URL drops the `evt=` query). It is a classic HTML form. Drive it with native selectors:

```bash
# 1. Set destination folder via the native <select name="oeFolderID">.
#    The option text matches the folder name; visible options come from the
#    existing breadcrumb chain — pick the deepest one available rather than
#    walking step-by-step. Trailing whitespace may pad displayed names.
playwright-cli select "select[name=oeFolderID]" "BCDA-9155"

# 2. Set the object name (input is `saveAsReportName`, prefilled "New Dashboard").
playwright-cli fill "input[name=saveAsReportName]" "DSH_MultiDataset"

# 3. Click the OK submit button. Its `name` attribute is dynamically generated
#    per-page-load (e.g. name="26005"); read it from the SaveReport form first:
#      document.forms.SaveReport.querySelector('input[type=submit][value=OK]').name
playwright-cli click "input[name='<dynamicName>']"

# 4. Post-save: page renders 'Run newly saved dashboard' / 'Return to original dashboard'.
playwright-cli click "input[value='Run newly saved dashboard']"
```

**Why:** The earlier "Switch to Shared Reports via the location combobox, then double-click into the target folder" path describes Library, not BI Web 26.06. On 26.06, the breadcrumb-aware native `<select>` is faster and avoids the dblclick / pagination dance entirely. If the target folder is NOT in the prefilled options, the agent must navigate via a different entry (e.g. open the folder before invoking Save As) — the picker only lists the breadcrumb chain.

> **Folder `<select>` duplicate-option hang.** The `oeFolderID` options can contain duplicates (e.g. `Shared Reports` appears twice with the same GUID when the breadcrumb chain re-enters Shared Reports). `playwright-cli select "select[name=oeFolderID]" "<label>"` then enters a retry loop (`retrying select option action — waiting 500ms`) because Playwright cannot uniquely resolve the option by visible label. Set the value directly via JS using the folder GUID:
>
> ```javascript
> () => {
>   const sel = document.querySelector('select[name=oeFolderID]');
>   sel.value = '<destinationFolderGUID>';
>   sel.dispatchEvent(new Event('change', { bubbles: true }));
>   return { selectedFolder: sel.value, selectedText: sel.options[sel.selectedIndex]?.text };
> }
> ```
>
> Discover GUIDs by `Array.from(sel.options).map(o => ({ value: o.value, text: o.text.trim() }))` — leading whitespace encodes breadcrumb depth, so always trim before matching.

> **ObjectBrowser dialog reference:** widget map, search vs browse, pagination → see [`./object-browser.md`](./object-browser.md).

> **Selector / Filter widget creation:** see [`./filter-panel.md`](./filter-panel.md) for the full Insert / Bind / Link / Verify recipe (BI Web specifics) and [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface 4-step rule.

> **Prompt panel re-presents on first run after Save As:** see [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md). Includes the BI Web example.
````

- [ ] **Step 3: Verify line count and key markers**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-save.md
grep -c 'saveAsReportName\|VIDND-mask\|oeFolderID' skills/strategy-test/domain-skills/bi-web/dashboard-save.md
```
Expected: line count between 60 and 80; marker count ≥ 5 (each of the three terms appears, several with multiple hits).

- [ ] **Step 4: Verify cross-links resolve**

Run:
```bash
for rel in ./dashboard-authoring.md ./object-browser.md ./filter-panel.md ../_shared/prompt-on-first-run.md ../_shared/selector-recipe.md ../library/dashboard-authoring.md; do
  test -e "skills/strategy-test/domain-skills/bi-web/$rel" && echo "OK $rel" || echo "MISSING $rel"
done
```
Expected: six `OK` lines.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/dashboard-save.md
git commit -m "docs(strategy-test): add bi-web/dashboard-save.md (VIDND mask + 26.06 HTML Save As)"
```

---

## Task 3: Slim `library/dashboard-authoring.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/library/dashboard-authoring.md`

Goal: 209 → ≤ 195 lines. Remove the viz-type inventory table and the "Visualization-specific data slots" section; trim the redundant "refs regenerated" gotcha into a one-line cross-link.

- [ ] **Step 1: Record baseline**

Run:
```bash
wc -l skills/strategy-test/domain-skills/library/dashboard-authoring.md
```
Expected: `209`. If the actual count differs, STOP and re-read the file — the diff offsets in subsequent steps assume this baseline.

- [ ] **Step 2: Add the cross-link entry under "Cross-surface rules (read FIRST)"**

Find line 7 (currently `- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As`) and insert a new bullet immediately after it:

```markdown
- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule
```

- [ ] **Step 3: Add the new file to the Related line**

Find line 2 (the `**Related:**` line) and append ` ,[../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)` before the closing newline. Comma-and-space format must match the existing comma-separated list — open and check that it parses as a continuous one-line list.

After this step, the Related line should look like:

```
**Related:** [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
```

- [ ] **Step 4: Remove the "Visualization type inventory (complete)" subsection**

Delete the block from `### Visualization type inventory (complete)` through the end of its markdown table (current lines 80–92 in the pre-edit file). After deletion, the section above it (the `### Change visualization type` code block) is immediately followed by `## Create a report first when you need a custom attribute set`.

In its place, insert a single line at the bottom of the `## Change visualization type` section, just before `## Create a report first ...`:

```markdown
> Sub-type inventory (Grid / KPI / Bar / Line / Pie / Map / More / Custom): see [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Visualization type inventory".
```

- [ ] **Step 5: Remove the "Visualization-specific data slots" section**

Delete the heading `## Visualization-specific data slots` and its four bullet list items (current lines 136–141 in the pre-edit file). The section above (`## Selector creation is a 4-step recipe`) is now immediately followed by `## Save As to a specific folder`.

- [ ] **Step 6: Trim the "Add data to a visualization" gotcha**

Find the "**Gotcha:** After double-clicking an attribute, the page refs are regenerated. Always take a fresh snapshot before double-clicking the metric." line (currently line 124). Replace that one-line `**Gotcha:**` paragraph with:

```markdown
> **Refs regenerate between binds** — take a fresh snapshot before each next double-click. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule".
```

This keeps the Library-specific operational note but offloads the *why* to the shared rule.

- [ ] **Step 7: Verify post-edit line count and absent content**

Run:
```bash
wc -l skills/strategy-test/domain-skills/library/dashboard-authoring.md
grep -c '^### Visualization type inventory\|^## Visualization-specific data slots' skills/strategy-test/domain-skills/library/dashboard-authoring.md
grep -c 'visualization-catalog' skills/strategy-test/domain-skills/library/dashboard-authoring.md
```
Expected:
- line count: between 188 and 198 (must be `< 200`)
- second grep: `0` (deleted headings gone)
- third grep: ≥ 3 (Related line, Cross-surface rules block, the inline `> Sub-type inventory` pointer, and the bind-rule cross-link)

- [ ] **Step 8: Verify cross-links resolve**

Run:
```bash
test -e skills/strategy-test/domain-skills/_shared/visualization-catalog.md && echo OK
```
Expected: `OK`.

- [ ] **Step 9: Commit**

```bash
git add skills/strategy-test/domain-skills/library/dashboard-authoring.md
git commit -m "docs(strategy-test): slim library/dashboard-authoring.md — move viz catalog to _shared"
```

---

## Task 4: Slim `bi-web/dashboard-authoring.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md`

Goal: 254 → ≤ 200 lines. Remove the Save-flow section (now in `dashboard-save.md`); shrink the "Re-find the VIUnitList widget" prose preamble (keeps the JS snippet); add cross-links at the top.

- [ ] **Step 1: Record baseline**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```
Expected: `254`. If different, STOP and re-read.

- [ ] **Step 2: Add the cross-link entry under "Cross-surface rules (read FIRST)"**

Find line 7 (currently `- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As`) and insert a new bullet immediately after it:

```markdown
- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule
```

- [ ] **Step 3: Add `dashboard-save.md` and `visualization-catalog.md` to the Related line**

Find line 2 (the `**Related:**` line) and append before the closing newline:

```
, [./dashboard-save.md](./dashboard-save.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
```

After this step, the Related line ends with `…, [./dashboard-save.md](./dashboard-save.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)`.

- [ ] **Step 4: Replace the Save-flow content with a cross-link section**

Locate the section starting at `## Save dialog — clear the VIDND mask first` (current line 197) and delete everything from that heading through the end of the file (current line 254 — the closing blockquote about the prompt panel).

Append at the end of the file (where the deleted section started) this replacement section:

```markdown
## Save flow

The Save flow lives in a dedicated file because the 26.06 surface uses a full HTML form rather than an in-canvas mstrmojo dialog:

> **See [`./dashboard-save.md`](./dashboard-save.md)** — clear the VIDND mask, drive the 26.06 HTML Save As form (folder `<select>`, `saveAsReportName`, dynamic submit-button name), and handle the folder duplicate-option hang.

> **Prompt panel re-presents on first run after Save As:** see [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md). Includes the BI Web example.
```

The two `> See ...` cross-references for ObjectBrowser and filter-panel/selector-recipe migrated with the content into `dashboard-save.md`; they are intentionally NOT duplicated here. The single remaining one-liner is enough for an agent to reach them via `dashboard-save.md`.

- [ ] **Step 5: Shrink the "Re-find the VIUnitList widget between binds" preamble**

Locate the existing block (the multi-paragraph `> **Re-find the VIUnitList widget between binds.**` blockquote that introduces the JS snippet — currently lines 183–195). Replace JUST the prose preamble (the sentence ending in `between binds:`) with this one-liner, keeping the JS code block immediately after it intact:

```markdown
> **Re-find the VIUnitList widget between binds** — the dataset-panel `mstrmojo-VIUnitList` widget is destroyed and recreated after each successful `doubleClickItem`; reusing the stale id throws inside `submitUndoRedoUpdates → handleError`. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule". Re-locate by `cssClass.includes('VIUnitList')` + item-name check between binds:
```

This collapses the 5-line prose preamble into a 1-line cross-link bullet while keeping the BI Web-specific JS recipe immediately below.

- [ ] **Step 6: Verify post-edit line count and absent content**

Run:
```bash
wc -l skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c '^## Save dialog — clear the VIDND mask first\|^### Save As page on 26.06' skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c 'saveAsReportName\|oeFolderID\|VIDND-mask' skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
grep -c 'dashboard-save\|visualization-catalog' skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
```
Expected:
- line count: between 190 and 202 (must be `< 205`; ideally `< 200`)
- second grep: `0` (Save section headings deleted)
- third grep: `0` (none of the Save-only markers remain in this file)
- fourth grep: ≥ 4 (Cross-surface block, Related line, Save flow cross-link section, bind-rule cross-link)

If the file is `≥ 200`, trim by tightening any other multi-paragraph preamble (e.g. the NBSP-normalization or the Add-2nd-dataset note) — the JS-snippet payloads stay intact, only the prose leads compress. Do NOT add a `dashboard-management.md` split here.

- [ ] **Step 7: Verify cross-links resolve**

Run:
```bash
for rel in ./dashboard-save.md ../_shared/visualization-catalog.md ../_shared/prompt-on-first-run.md; do
  test -e "skills/strategy-test/domain-skills/bi-web/$rel" && echo "OK $rel" || echo "MISSING $rel"
done
```
Expected: three `OK` lines.

- [ ] **Step 8: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md
git commit -m "docs(strategy-test): slim bi-web/dashboard-authoring.md — extract save flow, link shared catalog"
```

---

## Task 5: Update `_shared/README.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/_shared/README.md`

- [ ] **Step 1: Add the new file under "## Files"**

Open `skills/strategy-test/domain-skills/_shared/README.md`. Under the `## Files` heading, immediately after the `dashboard-formatting.md` bullet (currently line 11), insert:

```markdown
- [visualization-catalog.md](./visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the "double-click + re-find between binds" binding rule (BI Web + Library)
```

- [ ] **Step 2: Verify the entry is present and the file resolves**

Run:
```bash
grep -c 'visualization-catalog.md' skills/strategy-test/domain-skills/_shared/README.md
test -e skills/strategy-test/domain-skills/_shared/visualization-catalog.md && echo OK
```
Expected: grep count ≥ 1; `OK`.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/_shared/README.md
git commit -m "docs(strategy-test): index visualization-catalog.md in _shared/README.md"
```

---

## Task 6: Update `bi-web/README.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/bi-web/README.md`

- [ ] **Step 1: Add `dashboard-save.md` to the topic list**

Open `skills/strategy-test/domain-skills/bi-web/README.md`. Under `## Topic files`, immediately after the `dashboard-authoring.md` bullet (currently line 45), insert:

```markdown
- [dashboard-save.md](dashboard-save.md) — VIDND-mask clearing after selector commit, and the 26.06 HTML Save As form (native `<select name=oeFolderID>` + `saveAsReportName` + dynamic submit-button name); folder duplicate-option hang
```

- [ ] **Step 2: Update the `dashboard-authoring.md` description to drop the now-extracted scope**

Find the existing `- [dashboard-authoring.md](dashboard-authoring.md) — ...` line. Replace its summary with:

```markdown
- [dashboard-authoring.md](dashboard-authoring.md) — dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data. Save mechanics live in [dashboard-save.md](dashboard-save.md).
```

- [ ] **Step 3: Verify**

Run:
```bash
grep -c 'dashboard-save.md' skills/strategy-test/domain-skills/bi-web/README.md
grep -c '26.06 HTML Save As page' skills/strategy-test/domain-skills/bi-web/README.md
```
Expected: first grep ≥ 2 (one in the new entry, one in the updated `dashboard-authoring.md` description); second grep = `0` (the old "(incl. 26.06 HTML Save As page)" parenthetical is gone — it's now in the new bullet).

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-test/domain-skills/bi-web/README.md
git commit -m "docs(strategy-test): index dashboard-save.md in bi-web/README.md"
```

---

## Task 7: Update `library/README.md`

**Files:**
- Modify: `skills/strategy-test/domain-skills/library/README.md`

- [ ] **Step 1: Update the `dashboard-authoring.md` description**

Find the existing `- [dashboard-authoring.md](./dashboard-authoring.md) — end-to-end workflows: create dashboard, select dataset, add pages, change visualization type (full sub-type inventory), add data, Save As to folder. Source: strategy-test session 2026-04-25.` line. Replace it with:

```markdown
- [dashboard-authoring.md](./dashboard-authoring.md) — end-to-end workflows: create dashboard, select dataset, add pages, change visualization type, add data, Save As to folder. Viz sub-type inventory + per-type data slots live in [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md). Source: strategy-test session 2026-04-25.
```

The `(full sub-type inventory)` parenthetical is removed; a sentence pointing at the shared catalog is added.

- [ ] **Step 2: Verify**

Run:
```bash
grep -c 'full sub-type inventory' skills/strategy-test/domain-skills/library/README.md
grep -c 'visualization-catalog' skills/strategy-test/domain-skills/library/README.md
```
Expected: first grep = `0`; second grep ≥ 1.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/library/README.md
git commit -m "docs(strategy-test): point library/README.md at shared visualization-catalog"
```

---

## Task 8: Update `SKILL.md` topic map

**Files:**
- Modify: `skills/strategy-test/SKILL.md`

- [ ] **Step 1: Update the Library `dashboard-authoring.md` description (line 84 area)**

Find the existing line:

```
- [domain-skills/library/dashboard-authoring.md](domain-skills/library/dashboard-authoring.md) — create dashboard, dataset, pages, change visualization type (full sub-type inventory), Save As
```

Replace it with:

```
- [domain-skills/library/dashboard-authoring.md](domain-skills/library/dashboard-authoring.md) — create dashboard, dataset, pages, change visualization type, add data, Save As (viz catalog → `_shared/visualization-catalog.md`)
```

- [ ] **Step 2: Update the BI Web `dashboard-authoring.md` description (line 94 area)**

Find the existing line:

```
- [domain-skills/bi-web/dashboard-authoring.md](domain-skills/bi-web/dashboard-authoring.md) — BI Web dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page)
```

Replace it with:

```
- [domain-skills/bi-web/dashboard-authoring.md](domain-skills/bi-web/dashboard-authoring.md) — BI Web dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data (save → `bi-web/dashboard-save.md`)
- [domain-skills/bi-web/dashboard-save.md](domain-skills/bi-web/dashboard-save.md) — BI Web Save mechanics: VIDND-mask clearing and the 26.06 HTML Save As form
```

- [ ] **Step 3: Add `visualization-catalog.md` under "### By cross-surface rule"**

In the `### By cross-surface rule` block, after the `dashboard-formatting.md` bullet (currently line 113), insert:

```markdown
- [domain-skills/_shared/visualization-catalog.md](domain-skills/_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule (BI Web + Library)
```

- [ ] **Step 4: Verify**

Run:
```bash
grep -c 'visualization-catalog' skills/strategy-test/SKILL.md
grep -c 'dashboard-save.md' skills/strategy-test/SKILL.md
grep -c 'full sub-type inventory\|incl. 26.06 HTML Save As page' skills/strategy-test/SKILL.md
```
Expected:
- first grep: ≥ 2 (description on Library line + the new cross-surface-rule bullet)
- second grep: ≥ 2 (description on BI Web line + the new By-surface bullet)
- third grep: `0` (deprecated descriptions replaced)

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/SKILL.md
git commit -m "docs(strategy-test): update SKILL.md topic map for viz-catalog + dashboard-save"
```

---

## Task 9: Final verification — cross-file dead-link and budget audit

This task introduces no edits — only assertions. If any assertion fails, file a fix in a new commit before declaring the refactor done.

- [ ] **Step 1: Line-budget check**

Run:
```bash
for f in \
  skills/strategy-test/domain-skills/library/dashboard-authoring.md \
  skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md \
  skills/strategy-test/domain-skills/_shared/visualization-catalog.md \
  skills/strategy-test/domain-skills/bi-web/dashboard-save.md; do
  printf "%4d  %s\n" "$(wc -l < "$f")" "$f"
done
```
Expected:
- `library/dashboard-authoring.md`: `< 200`
- `bi-web/dashboard-authoring.md`: `< 205` (ideally `< 200`)
- `_shared/visualization-catalog.md`: `40–55`
- `bi-web/dashboard-save.md`: `60–80`

- [ ] **Step 2: No content duplication across files**

The viz-type inventory and the "Visualization-specific data slots" headings must appear in exactly one file each. The Save section markers must be in exactly one file each.

Run:
```bash
grep -rln '^### Visualization type inventory' skills/strategy-test/
grep -rln '^## Visualization-specific data slots\|^## Per-type data slots' skills/strategy-test/
grep -rln 'saveAsReportName' skills/strategy-test/
grep -rln 'mstrmojo-VIDND-mask' skills/strategy-test/
```
Expected:
- First: only `_shared/visualization-catalog.md`
- Second: only `_shared/visualization-catalog.md`
- Third: only `bi-web/dashboard-save.md`
- Fourth: only `bi-web/dashboard-save.md` (the `.mstrmojo-VIDND-mask` token may still be referenced by name in other files for context — but a hit there is a finding to inspect, not necessarily a bug)

- [ ] **Step 3: Dead-link scan in modified/created files**

Run:
```bash
node -e "
const fs = require('fs'); const path = require('path');
const files = [
  'skills/strategy-test/domain-skills/_shared/visualization-catalog.md',
  'skills/strategy-test/domain-skills/_shared/README.md',
  'skills/strategy-test/domain-skills/bi-web/dashboard-save.md',
  'skills/strategy-test/domain-skills/bi-web/dashboard-authoring.md',
  'skills/strategy-test/domain-skills/bi-web/README.md',
  'skills/strategy-test/domain-skills/library/dashboard-authoring.md',
  'skills/strategy-test/domain-skills/library/README.md',
  'skills/strategy-test/SKILL.md',
];
let bad = 0;
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const re = /\]\((\.[^)]+\.md)(#[^)]*)?\)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const target = path.resolve(path.dirname(f), m[1]);
    if (!fs.existsSync(target)) { console.log('DEAD', f, '->', m[1]); bad++; }
  }
}
console.log(bad === 0 ? 'OK' : 'DEAD_LINKS=' + bad);
"
```
Expected: trailing `OK`.

- [ ] **Step 4: Topic Map classifier still routes new files correctly (no code change required)**

Run:
```bash
node --input-type=module -e "
import('./lib/strategy-test/topicMap.mjs').then(({classifyTopicMapSection}) => {
  const cases = [
    ['domain-skills/_shared/visualization-catalog.md', 'By cross-surface rule'],
    ['domain-skills/bi-web/dashboard-save.md', 'By UI mechanic'],
  ];
  for (const [frag, want] of cases) {
    const got = classifyTopicMapSection(frag);
    console.log(got === want ? 'OK ' + frag : 'FAIL ' + frag + ' got=' + got + ' want=' + want);
  }
});
"
```
Expected: two `OK` lines (confirms the classifier still routes these paths without source changes).

- [ ] **Step 5: Manual read-through**

Open each modified file, scroll once top-to-bottom, and confirm:
- The `**Related:**` line lists every file referenced inline below.
- Every blockquote `> See ...` link still points at a real heading.
- No orphaned `### ` heading is left behind from the cuts (e.g., an empty `## Visualization-specific data slots` with no body).

This step is qualitative; no automated check.

- [ ] **Step 6: No commit needed** (this task is verification-only).

If any of Steps 1–5 turn up an issue, fix in a follow-up commit with message `docs(strategy-test): fix dashboard-authoring refactor follow-up — <issue>` and re-run the failing check.

---

## Done criteria

- All 8 edit tasks committed; Task 9 verification clean.
- `library/dashboard-authoring.md` and `bi-web/dashboard-authoring.md` both under 200 lines (or BI Web ≤ 205 if the bind-preamble trim leaves it just over — note in PR if so).
- `_shared/visualization-catalog.md` and `bi-web/dashboard-save.md` exist and are linked from all README/SKILL.md indexes.
- No content appears verbatim in two places.
- All cross-links resolve (no `DEAD_LINKS` output from Task 9 Step 3).
