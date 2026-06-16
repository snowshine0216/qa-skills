**Purpose:** BI Web dashboard *save* mechanics — clearing the VIDND mask after selector commits, and driving the 26.06 HTML Save As form (which replaces the older mstrmojo Save As dialog). For Library Save As mechanics, see [`../library/dashboard-authoring/lifecycle.md`](../library/dashboard-authoring/lifecycle.md) § "Save As to a folder".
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
