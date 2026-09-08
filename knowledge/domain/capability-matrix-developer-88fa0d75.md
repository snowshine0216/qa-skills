---
tags: [capability-matrix, developer, library, report-editor, parity, cili-1]
source: legacy-capability-research/capability-matrix-developer-88fa0d75
status: draft
---

# Developer (legacy reference for Library report-editor parity)

Developer is the legacy reference for Library report-editor parity under CILI-1. Workstation is a separate desktop surface in the three-way comparison. Library report editor is the CILI-1 target. Save Report Filters is ticketed as BCIN-9123.

## Capability matrix

```
id: developer-surface
values: Developer | Workstation | Library
axes: -
source: receipt:att-5#att-5

id: save-report-filters
values: Save Report Filters
axes: -
source: receipt:att-5#att-5

id: report-authoring
values: Developer Advanced | Workstation Advanced | Webstation/Library Partial
axes: -
source: receipt:att-5#att-5
```

## Unconfirmed

- id: cili1-ticketed-item:Object Alias
  reason: table-row assertion spans contain pipe characters that break the evidence-bindings table, so those CILI-1 ticketed items are not in the machine block
- id: report-data-options-gap:Metric Join Type
  reason: stanza id report-data-options-gap shares no token with several value spans
- id: save-as-display:Graph
  reason: excerpt lists Save As (Graph, Grid Graph, Grid types) as items without a ticket
- id: report-view:Graph
  reason: deprioritized for Library rather than confirmed as an in-scope parity value

## Evidence bindings

| stanza_id | value | receipt_token | assertion_span |
|---|---|---|---|
| developer-surface | Developer | receipt:att-5#att-5 | **Developer** is the legacy reference for Library report-editor parity (CILI-1). Workstation is treated as a separate desktop surface in the three-way comparison table. |
| developer-surface | Workstation | receipt:att-5#att-5 | Workstation is treated as a separate desktop surface in the three-way comparison table. |
| developer-surface | Library | receipt:att-5#att-5 | **Library report editor** is the target of CILI-1: close feature gaps versus Developer. |
| save-report-filters | Save Report Filters | receipt:att-5#att-5 | Save Report Filters ("Save filter as") |
| report-authoring | Developer Advanced | receipt:att-5#att-5 | **Report authoring** in the comparison table: Developer Advanced, Workstation Advanced, Webstation/Library Partial. |
| report-authoring | Workstation Advanced | receipt:att-5#att-5 | **Report authoring** in the comparison table: Developer Advanced, Workstation Advanced, Webstation/Library Partial. |
| report-authoring | Webstation/Library Partial | receipt:att-5#att-5 | **Report authoring** in the comparison table: Developer Advanced, Workstation Advanced, Webstation/Library Partial. |
