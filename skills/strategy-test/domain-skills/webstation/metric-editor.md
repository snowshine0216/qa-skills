**Purpose:** Drive the Workstation metric editor (`/apps/workstation/#/objects` → New Metric / right-click metric → Edit) — enter & validate a formula, reach the Options tab, toggle "Allow smart metric", save. Metrics are application objects, so (unlike attributes) **no schema-lock dance** is needed.
**Related:** [./README.md](./README.md), [./attribute-editor.md](./attribute-editor.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)

## Entry URL (mounts on direct navigation)

```
/MicroStrategyLibrary/apps/workstation/#/objects/new-metric?windowId=metricEditorNew&ctx=<base64-json>
```

`ctx` is base64 of `{"objectType":"Metric","projectId":"<projectId>","breadcrumbs":[{"label":"Objects","fullUrl":"/objects","path":"/objects"}]}`. Unlike the application editor, this route DOES mount the editor on direct navigation. The editor renders inside iframe **`metricEditorNew`** (the page also carries `globalSearch`).

```javascript
document.getElementById("metricEditorNew").contentDocument   // reach into the editor
```

## Tabs are gated behind formula validation

The editor tabs are **Formula · Breakdown · Formatting · Options**. With an empty or edited-but-unvalidated formula, **Breakdown / Formatting / Options are `[disabled]`** — you cannot reach "Allow smart metric" until the formula validates. Editing the formula again re-disables them until you re-validate. (This is the only behavior that changed in BCSM-6924 — see § Smart metric.)

## Formula: validate → commit (OK) unlocks the other tabs

The formula box is a **Monaco** editor (`textbox "Editor content;Press Alt+F1 for Accessibility Options."`). Three-step commit:

```bash
playwright-cli click <formula-textbox-ref>          # focus
playwright-cli type "Avg("                           # Monaco auto-closes the paren
# Insert the object from the right-hand Objects panel to get an UNAMBIGUOUS reference:
playwright-cli dblclick <Fact-Revenue-ref>           # → Avg(Revenue)
playwright-cli press Escape                           # dismiss the autocomplete hint
playwright-cli click <Validate-expression-ref>        # → "Valid Expression" (or an error)
playwright-cli click <formula-OK-ref>                 # COMMIT — now Breakdown/Formatting/Options enable
```

**Gotcha — ambiguous object names.** Typing a bare name like `Avg(Revenue)` fails validation with `Searching for 'Revenue' returned more than one match.` when a fact AND a metric share the name. Insert the object from the Objects/Facts panel (double-click) instead of typing its name, so the editor stores a typed reference. **Validate alone does not unlock the tabs — you must also click the formula sub-panel's OK** to commit the expression.

## Options tab — "Allow smart metric" and friends

After committing a valid formula, click the **Options** tab. Controls (top to bottom): Alias · Dynamic aggregation function · **Allow smart metric** (toggle) · Aggregation and subtotal behavior (dropdown) · Aggregate from base (toggle) · Subtotals from base (toggle) · Set as HTML content (toggle) · Function for default subtotal · Select the available subtotals (chips) · Metric join · Metric formula join · Advanced Properties.

Toggles are `role=checkbox` with accessible name `"Toggler icon"`; read state from `aria-checked` / the `[disabled]` flag in a snapshot. The form **does** grey out controls when they don't apply (e.g. "Aggregate from base" / "Subtotals from base" are `[disabled]` for a simple metric; "Aggregation and subtotal behavior" is disabled until smart metric is on) — so a NON-disabled control is a deliberate state, not an oversight.

### Smart metric is NOT formula-validated (BCSM-6924)

The "Allow smart metric" toggle is enabled (not greyed) for **any** validated expression — including a simple single-aggregation metric like `Avg(Revenue)`, which Strategy **Developer** greys out (smart metric only applies to compound metrics). It can be toggled on and the metric **saves with no server-side block**. So the only guard Workstation applies is "formula must validate first"; it does **not** mirror Developer's smart-metric-eligibility check. Treat "Allow smart metric enabled for a simple metric" as expected current behavior when reproducing parity defects.

## Save → Save As folder picker (parent document)

Top-right **Save** opens a **Save As** dialog rendered in the **parent document** (`[role=dialog]`, not inside the iframe). It has its own name textbox (defaults to the editor's Name), a folder tree rooted at the project, and a Save button that stays `[disabled]` until a folder is **selected** (single-click the folder label). `My Personal Objects` maps to `…/Profiles/<user>` — an isolated, safe target for throwaway fixtures. User Comments is optional.

```bash
playwright-cli click <top-Save-ref>
# parent-document dialog:
playwright-cli click <Save-As-name-textbox> ; playwright-cli type "QA-<ticket>-fixture"
playwright-cli click <Toggle-Project-node> ; playwright-cli click <My-Personal-Objects-label>
playwright-cli click <dialog-Save-ref>      # title → "Objects - New - <name>"; dialog closes; no error
```

## Cleanup (delete a fixture)

Find via the header search or `#/global-search`, right-click the row → **Delete**. The confirm for global-search results is a **parent-document** dialog with a **`Yes`** button — click that (not an in-iframe button), then re-search to confirm `present:false` (the grid does not always auto-refresh).
