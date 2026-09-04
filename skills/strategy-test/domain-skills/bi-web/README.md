**Purpose:** Map of the BI Web surface (`/MicroStrategy`) — URL shape, entry page, credential slot.
**Related:** [../../interaction-skills/login.md](../../interaction-skills/login.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../library/README.md](../library/README.md), [../webstation/README.md](../webstation/README.md), [./folder-enumeration.md](./folder-enumeration.md)
## The documented `playwright-cli click 'input[type=submit]'` for the BI Web server-login form now fails Playwright strict mode: the form renders TWO submit inputs, id 3054 value='Login' and id 3001 value='Cancel'. The call errors with a locator-ambiguity dump and presses nothing - which reads like a stalled login, not a selector bug. Target by value instead. The same shape recurs on the license-compliance interstitial (Continue / Apply / OK / Cancel all present as submit/button inputs), where only input[value="Continue"] advances to Home.

```text
playwright-cli fill '#Uid' "$QA_BI_DEFAULT_USER"
playwright-cli fill '#Pwd' "$QA_BI_DEFAULT_PASS"
playwright-cli click 'input[value="Login"]'      # NOT input[type=submit] -> strict-mode violation (Login + Cancel)
sleep 7
playwright-cli click 'input[value="Continue"]'   # license-compliance interstitial; page stays 'Login. Strategy' until dismissed
playwright-cli --raw eval '() => document.title'  # expect 'Home. Strategy'
```

Evidence: an earlier run Stage-5 BI Web project login on tec-l-1265449 (Strategy ONE July 2026)
## A BI Web license-compliance warning can render two Continue inputs at once. The visible #continue0 control first expands the warning; only then does the numeric-id #3054 Continue become visible and complete project entry. A generic input[value=Continue] locator is a strict-mode violation, and #3054 is initially hidden.

```text
playwright-cli click '#continue0'
sleep 2
playwright-cli click '[id="3054"]'
playwright-cli --raw eval '() => document.title'  # expect Shared Reports. Strategy or Home. Strategy
```

Evidence: an earlier run on HyperNow BI Web
## URL shape

```
https://<host>/MicroStrategy
```

BI Web is the legacy task-oriented UI (reports, documents, folders). Shares the same MicroStrategy Intelligence Server session as Library, so credentials and `JSESSIONID` carry over.

### Welcome page → project login

A bare `/MicroStrategy` (or `/MicroStrategy/servlet/mstrWeb`) lands on a project-tile grid (page title `WELCOME. Strategy`). Clicking a tile is unreliable — an absolutely-positioned `<a class="mstrLargeIconViewItemLink">` overlays the visible cell and intercepts pointer events, so `playwright-cli click` against the tile or its inner link can stall on `intercepts pointer events`.

Skip the tile click by going directly to the project-login URL. Encode spaces in the project name as `+`:

```bash
playwright-cli goto "$QA_BI_DEFAULT_URL/servlet/mstrWeb?evt=3010&src=mstrWeb.3010&loginReq=true&Server=<iserver-alias>&ServerAlias=<iserver-alias>&Project=MicroStrategy+Tutorial&Port=<port>"
```

The `Server` / `ServerAlias` / `Project` / `Port` quadruple is the canonical project handle and recurs in every BI Web event URL once authenticated.

### Login form + click-through navigation (no event URLs)

Verified stg-env 2026-06-10 — when navigating by clicks instead of event URLs:

- The server login form is `#Uid` / `#Pwd` plus a submit `<input>` whose id is the NUMERIC string
  `3054` — invalid as a CSS `#id` selector. Target `input[type=submit]` instead.
- The FIRST project entry after server login shows an interstitial project-login page that is
  **submit-only** (the session carries credentials; no `#Uid` present) — click `input[type=submit]`
  when `/Login/.test(document.title)` and `#Uid` is absent. Later entries land on `Home. Strategy`
  directly.
- Navigate folders/objects by DOM-clicking **exact-text `<a>` anchors** ("Shared Reports", the object
  name). Text-search clicks can hit the welcome/home tiles' description text instead of the link.
- **Object rendering is SLOW** — a dashboard can take ~25s after `document.title` updates, with
  `document.body.innerText` empty meanwhile. Poll innerText for expected content; a navigation-idle
  wait alone is NOT a rendered signal.
- **Browser BACK is unsafe** — BI Web navigation is POST-driven; history back lands on a
  `chrome-error://` page. To open another object, re-open the BI Web URL from scratch (the session
  holds, no re-login).

### Common event IDs

| `evt=` | Page |
|--------|------|
| `3010` | Project home (after login) |
| `3031` | My Subscriptions (incl. Personal View Subscriptions — see [personal-views.md](personal-views.md)) |
| `3002` | Shared Reports |
| `3003` | My Reports |
| `3018` | History List |
| `3187` | Create Dashboard |

## Credential slot

```
QA_BI_<SLOT>_URL
QA_BI_<SLOT>_USER
QA_BI_<SLOT>_PASS
```

## Topic files

- [dashboard-authoring.md](dashboard-authoring.md) — dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data. Save mechanics live in [dashboard-save.md](dashboard-save.md).
- [dashboard-save.md](dashboard-save.md) — VIDND-mask clearing after selector commit, and the 26.06 HTML Save As form (native `<select name=oeFolderID>` + `saveAsReportName` + dynamic submit-button name); folder duplicate-option hang
- [structural-authoring.md](structural-authoring.md) — chapters / pages / freeform overlays: Insert Page, Insert Chapter, rename via EditableLabel, insert TextBox / Shape overlay
- [filter-panel.md](filter-panel.md) — canvas Insert-toolbar filter widgets; full 4-step (Insert / Bind / Link Target / Verify) flow for Element/Value Filter, Attribute/Metric Selector, Panel Selector
- [object-browser.md](object-browser.md) — `mstr583` ObjectBrowser dialog widget map, search vs browse mode, 50-item alphabetical pagination
- [report-authoring.md](report-authoring.md) — create report in Design Mode, add metrics/attributes, add prompt to filter, save to folder
- [prompt-authoring.md](prompt-authoring.md) — create value/element-list/qualification/object prompts; `promptType` URL mapping
- [document-authoring.md](document-authoring.md) — create Report Services Document, add dataset section, handle two-OK-button quirk, save
- [personal-views.md](personal-views.md) — create, run, edit, and delete Personal Views (saved selector/prompt/filter state) for dashboards, documents, and reports
- [report-save.md](report-save.md) — Save a Design Mode report via the `force-save-as` feature flip; Save As dialog two-OK-button gotcha
- [report-fixture-limits.md](report-fixture-limits.md) — Fixtures BI Web Design Mode cannot author (User Hierarchy, locked-element-list, per-user ACL); zero-attribute hierarchy verification recipe
- [tutorial-i18n-fixtures.md](tutorial-i18n-fixtures.md) — OOB non-ASCII attribute/folder fixtures shipped in Tutorial (`SGB-Trägerschaft`, `Unterbeschäftigung_AST`, German folders) for i18n display tests
- [dashboard-viz.md](dashboard-viz.md) — Add visualizations via canvas Insert toolbar (Viz Gallery flow, real-mouse coords); bind data via dblclick + VIUnitList re-find rule
- [derived-attribute-editor.md](derived-attribute-editor.md) — Bake a derived attribute into a 26.06 dashboard via the inline Formula Editor; type-into-formula + `@` form-picker for `Region@ID`

> For operating on existing canvas controls (Delete a selector / viz, Change Visualization, Sort, etc.) see the cross-surface [`_shared/control-operations.md`](../_shared/control-operations.md) — BI Web mechanic is verified there.

## TODO

- [x] Login flow specific to BI Web — see "Login form + click-through navigation" above.
- [ ] Report prompt interaction.
- [ ] Export / share surfaces.
