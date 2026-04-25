**Purpose:** Create a new Report Services Document in BI Web — add an existing report as a dataset section, handle the document editor, save to a folder. Documents differ from dashboards: they use the Report Services Document editor (evt=3001) and are structured around sections/panels rather than a free-form canvas.
**Related:** [./README.md](./README.md), [./report-authoring.md](./report-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Open a new blank document

```bash
# Navigate to BI Web — new blank Report Services Document
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3001&src=mstrWeb.3001"
# Page title becomes "New Document. Strategy" (or similar) when the editor loads
```

## Document vs Dashboard — key differences

| Aspect | Dashboard (evt=3187) | Document (evt=3001) |
|---|---|---|
| Editor type | Flash-based dossier editor | Report Services Document editor |
| Layout | Free-form canvas | Section-based (Header, Body, Footer) |
| Dataset add | "Add Existing Objects" modal (mstr418) auto-launches | Dataset panel — similar but different widget IDs |
| Primary use | KPI dashboards, visualizations | Pixel-perfect reports, statements, invoices |
| Prompted execution | Prompt panel appears before render | Prompt panel appears before render |

## Add report as dataset section (UI flow)

1. After the editor opens, look for a **Datasets** panel (left side) or **Insert > Dataset** menu.
2. Click **Add Dataset** → **Existing Object** (opens the ObjectBrowser dialog — same widget map as `dashboard-authoring.md`).
3. Navigate to the report folder (`Shared Reports > _strategy-test > report`).
4. Single-click the report → **Select**.
5. The report is added as a dataset. Drag fields from the dataset onto the document body section to render data.

> **Gotcha:** The ObjectBrowser dialog in Document editor may use different widget IDs than the Dashboard editor. Capture actual IDs via `Object.keys(mstrmojo.all)` during a live run.

## Add dataset — ObjectBrowser widget map (Document editor)

| Widget ID | Role | Note |
|---|---|---|
| TBD | Dialog container | Capture via `Object.keys(mstrmojo.all)` on live run |
| TBD | Pagination | Same `captureDomEvent` pattern as dashboard-authoring.md |

Refer to [./dashboard-authoring.md](./dashboard-authoring.md) § ObjectBrowser widget map for the pattern — IDs differ per session.

## Navigate to report folder in ObjectBrowser

Same pagination pattern as [./dashboard-authoring.md](./dashboard-authoring.md) § 50-item pagination. The report folder `_strategy-test` starts with an underscore and sorts early (page 1).

```javascript
// Enumerate items in the dialog (substitute real widget ID for TBD):
const dlg = document.querySelector('[class*=ObjectBrowser],[id*=ObjBrowser]');
const texts = Array.from(dlg.querySelectorAll('[class*=item],[class*=Item]'))
  .filter(n => n.offsetHeight > 0 && n.textContent.trim().length < 60)
  .map(n => n.textContent.trim());
```

## Save document (Save As)

```bash
playwright-cli click "text=File"
playwright-cli click "text=Save As..."
```

In the Save As dialog:
1. Navigate to `Shared Reports > _strategy-test > document`.
2. Type the document name.
3. Click Save.

> **Note:** `documentFolderId` is not yet in `env.json`. Add it after first discovering it via `folderBrowse` task or from the URL when navigating to the document folder in the ObjectBrowser.

## Prompted document execution

If the report dataset has a prompt, the document will prompt the user at run/view time. The prompt panel appears before the document renders — same prompt interaction as a prompted report.

```bash
# When the prompt panel appears, look for:
# - Input field (Value prompt): playwright-cli fill "input[name*=prompt]" "42"
# - Attribute element list: playwright-cli click on element items, then "Run Document"
playwright-cli click "text=Run Document"  # or "Finish" button
```

## Add Dataset button — JS click required

The **Add Dataset** button (`#tbDatasetNew2Button`) inside the Dataset Objects panel is often intercepted by invisible overlay elements. `playwright-cli click` on its `aria-ref` times out. Use a JS click instead:

```bash
playwright-cli eval '() => { document.querySelector("#tbDatasetNew2Button").click(); return "clicked"; }'
```

After clicking, the Select Dataset browser opens showing Shared Reports. Navigate with `dblclick` (folder navigation) and single `click` (select report).

## Select Dataset dialog — two OK buttons

The page contains two `<input type="button" value="OK">` elements when the Select Dataset dialog is open. `playwright-cli click` matches the first one (`#ok`) which belongs to a different widget and has no effect. Click the dataset dialog's OK by ID:

```bash
playwright-cli eval '() => { document.getElementById("id_mstr260").click(); return "clicked OK"; }'
```

**Gotcha:** `id_mstr260` is the dataset dialog OK as of 2026-04-25. If the dialog fails to close, enumerate with `document.querySelectorAll('input[value="OK"]')` and identify by offsetParent visibility.

## Known folder IDs (from env.json)

| Path | ID |
|---|---|
| `Shared Reports > _strategy-test > report` | `60723D5F6B43E7B183529B91268C29A9` |
| `Shared Reports > _strategy-test > document` | `5AE4FB0CF5477B83C0FB6A80D868CB8C` |
| `Shared Reports > _strategy-test > prompt` | `6E677589CC42E49F55AEBF90AF9129B4` |

## TODO

- [x] Discover `documentFolderId` and add to `env.json`. (ID: `5AE4FB0CF5477B83C0FB6A80D868CB8C`)
- [ ] Capture real widget IDs for the Document editor ObjectBrowser.
- [ ] Verify prompted document prompt-panel selectors.

## Capture anything new

Append to `../../drafts/inbox.md` with the document editor widget IDs and any Save As flow quirks discovered during a live run.
