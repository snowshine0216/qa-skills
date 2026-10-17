---
tags: [capability-matrix, developer, report-filter, library]
source: legacy-capability-research/capability-matrix-developer-report-filter-03d524d7
status: draft
---

# Developer report filter

Remote research for the decided legacy reference "Developer report filter" returned one Confluence summary. It does not state a version or build gate. MDX cube reports store the report filter on the unit limit. Embedded and shortcut report filters differ in who loads the definition and whether edit is enabled.

## Capability matrix

```
id: mdx-report-filter-storage
values: unit limit
axes: -
source: receipt:att-5#att-5

id: embedded-filter-edit
values: edit is enabled
axes: -
source: receipt:att-5#att-5

id: shortcut-filter-edit
values: edit is disabled
axes: -
source: receipt:att-5#att-5

id: developer-save-report-filter
values: standalone filter
axes: -
source: receipt:att-5#att-5

id: add-to-report-filter
values: Add to Report Filter
axes: -
source: receipt:att-5#att-5

id: add-as-embedded
values: Add as embedded
axes: -
source: receipt:att-5#att-5

id: replace-with-shortcut
values: Replace with shortcut
axes: -
source: receipt:att-5#att-5

id: replace-with-copy
values: Replace with copy
axes: -
source: receipt:att-5#att-5

id: report-filter-prompt
values: Report Filter Prompt
axes: -
source: receipt:att-5#att-5

id: filter-definition-shape
values: isEmbedded | standaloneFilter
axes: -
source: receipt:att-5#att-5

id: modeling-service-embed-into-report
values: does not yet have the capability to embed a filter into a report
axes: -
source: receipt:att-5#att-5
```

## Unconfirmed

- id: add-as-embedded:Library Report
  reason: the action table leaves the Library Report cell blank and only describes "Create and copy the filter as embedded"
- id: replace-with-shortcut:Developer Report
  reason: the action table leaves both surface cells blank and only describes "Delete and add"
- id: replace-with-copy:Developer Report
  reason: the action table leaves both surface cells blank and only describes "Delete and add as embedded"

## Evidence bindings

| stanza_id | value | receipt_token | assertion_span |
|---|---|---|---|
| mdx-report-filter-storage | unit limit | receipt:att-5#att-5 | On an MDX cube report, the report filter is stored on the unit limit, not on the embedded filter. |
| embedded-filter-edit | edit is enabled | receipt:att-5#att-5 | **Add as embedded** and **replace as copy**: the server loads the embedded filter definition, and edit is enabled. |
| shortcut-filter-edit | edit is disabled | receipt:att-5#att-5 | **Replace as shortcut**: the client loads the filter definition, edit is disabled, and a change forces the filter to be saved as an embedded filter through a saving flag. |
| developer-save-report-filter | standalone filter | receipt:att-5#att-5 | Developer can save part or all of a report filter definition as a standalone filter. |
| add-to-report-filter | Add to Report Filter | receipt:att-5#att-5 | Add to Report Filter |
| add-as-embedded | Add as embedded | receipt:att-5#att-5 | Add as embedded |
| replace-with-shortcut | Replace with shortcut | receipt:att-5#att-5 | Replace with shortcut |
| replace-with-copy | Replace with copy | receipt:att-5#att-5 | Replace with copy |
| report-filter-prompt | Report Filter Prompt | receipt:att-5#att-5 | Report Filter Prompt |
| filter-definition-shape | isEmbedded | receipt:att-5#att-5 | An embedded qualification uses `predicate_filter_qualification` whose nested filter has `isEmbedded: true`. |
| filter-definition-shape | standaloneFilter | receipt:att-5#att-5 | A shortcut uses a `standaloneFilter` object with `objectId`, `subType: filter`, and a name, without an embedded tree. |
| modeling-service-embed-into-report | does not yet have the capability to embed a filter into a report | receipt:att-5#att-5 | The page says the modeling service does not yet have the capability to embed a filter into a report. |
