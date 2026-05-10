**Purpose:** Map of the BI Web surface (`/MicroStrategy`) — URL shape, entry page, credential slot.
**Related:** [../library/README.md](../library/README.md), [../webstation/README.md](../webstation/README.md), [../../interaction-skills/login.md](../../interaction-skills/login.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## URL shape

```
https://<host>/MicroStrategy
```

BI Web is the legacy task-oriented UI (reports, documents, folders). Shares the same MicroStrategy Intelligence Server session as Library, so credentials and `JSESSIONID` carry over.

## Credential slot

```
QA_BI_<SLOT>_URL
QA_BI_<SLOT>_USER
QA_BI_<SLOT>_PASS
```

## Topic files

- [dashboard-authoring.md](dashboard-authoring.md) — dashboard *lifecycle*: create, add/remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page)
- [filter-panel.md](filter-panel.md) — canvas Insert-toolbar filter widgets; full 4-step (Insert / Bind / Link Target / Verify) flow for Element/Value Filter, Attribute/Metric Selector, Panel Selector
- [object-browser.md](object-browser.md) — `mstr583` ObjectBrowser dialog widget map, search vs browse mode, 50-item alphabetical pagination
- [report-authoring.md](report-authoring.md) — create report in Design Mode, add metrics/attributes, add prompt to filter, save to folder
- [prompt-authoring.md](prompt-authoring.md) — create value/element-list/qualification/object prompts; `promptType` URL mapping
- [document-authoring.md](document-authoring.md) — create Report Services Document, add dataset section, handle two-OK-button quirk, save
- [personal-views.md](personal-views.md) — create, run, edit, and delete Personal Views (saved selector/prompt/filter state) for dashboards, documents, and reports

## TODO

- [ ] Login flow specific to BI Web (if it differs from Library).
- [ ] Report prompt interaction.
- [ ] Export / share surfaces.
