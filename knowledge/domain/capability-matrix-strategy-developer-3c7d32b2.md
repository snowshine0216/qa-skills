---
title: Capability Matrix — Strategy Developer
tags: [capability-matrix, strategy-developer, parity, report, workstation, library]
source: legacy-capability-research/capability-matrix-strategy-developer-3c7d32b2
source_files: []
status: draft
---

# Strategy Developer (legacy reference)

Developer is the legacy VB6 client. Workstation is the named successor for customer transition. Library is a co-surface on several documented Developer-parity features. The supplied Confluence-summary receipt does not document saving a report as SQL view, SQL-view reopen, or a Library `?sv` consumption URL.

## Capability matrix

```
id: developer-surface
values: Developer | Workstation | Library
axes: -
source: receipt:att-5#att-5

id: developer-property-dialog
values: VLDB Properties | Document Caching | Grid/Report Data Options | Advanced Sorting | Format Properties
axes: -
source: receipt:att-5#att-5

id: vldb-object-type
values: report | dashboard/document
axes: -
source: receipt:att-5#att-5
```

## Unconfirmed

- id: save-display-mode:SQL-view
  reason: the confluence-summary receipt states the selected pages do not document saving a report as SQL view vs Grid, subtype 770, subType/dmd/shouldOpenInSQLView, pause-mode SQL fetch, or Library ?sv view vs Edit.
- id: save-display-mode:Grid
  reason: same receipt — no Developer SQL-view/Grid save-type selector is named as a display mode.
- id: library-open-route:sv-query
  reason: the receipt states no SQL-view reopen or ?sv URL contract.
- id: report-subtype:770
  reason: subtype 770 is named only as something the pages do not support as capability evidence.

## Evidence bindings

| stanza_id | value | receipt_token | assertion_span |
|---|---|---|---|
| developer-surface | Developer | receipt:att-5#att-5 | **Developer** is the legacy VB6 client |
| developer-surface | Workstation | receipt:att-5#att-5 | **Workstation** is the intended successor for customer transition off Developer (PRD-81). |
| developer-surface | Library | receipt:att-5#att-5 | **Library** appears as a co-surface on several listed parity features (prompts, report templates, cube repoint, object-browser grid). BCIN-8171’s object-browser grid is Library Report Object Browser vs Developer object browser. |
| developer-property-dialog | VLDB Properties | receipt:att-5#att-5 | In-scope Developer dialogs to port: **VLDB Properties, Document Caching, Grid/Report Data Options, Advanced Sorting, Format Properties**. |
| developer-property-dialog | Document Caching | receipt:att-5#att-5 | In-scope Developer dialogs to port: **VLDB Properties, Document Caching, Grid/Report Data Options, Advanced Sorting, Format Properties**. |
| developer-property-dialog | Grid/Report Data Options | receipt:att-5#att-5 | In-scope Developer dialogs to port: **VLDB Properties, Document Caching, Grid/Report Data Options, Advanced Sorting, Format Properties**. |
| developer-property-dialog | Advanced Sorting | receipt:att-5#att-5 | In-scope Developer dialogs to port: **VLDB Properties, Document Caching, Grid/Report Data Options, Advanced Sorting, Format Properties**. |
| developer-property-dialog | Format Properties | receipt:att-5#att-5 | In-scope Developer dialogs to port: **VLDB Properties, Document Caching, Grid/Report Data Options, Advanced Sorting, Format Properties**. |
| vldb-object-type | report | receipt:att-5#att-5 | ?type=3` (report) or `type=55` (dashboard/document) |
| vldb-object-type | dashboard/document | receipt:att-5#att-5 | ?type=3` (report) or `type=55` (dashboard/document) |
