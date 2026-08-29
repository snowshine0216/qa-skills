# Stage 8 eyeball — qa-wdio-author extract vs prototype 20 consume freeze

Captured 2026-08-29 this turn on `wayfinder/qpo-pr-suspicion-and-defect-refine-s8` by running `consumeE2eSuggestions` on `skills/qa-wdio-author/scripts/test/inputs/fixtures/prototype-20-e2e.md` (parent `## Automation suggestions` wrap of the ticket 20 e2e table; unit `###` omitted) then `renderAutomationPlan` with the extract `skips`.

This is consume freeze, **not** a live BCIN-9016 author run. No GUIDs in the extract.

## Six Library `purpose` strings (byte-for-byte vs ticket 20 Consume freeze preview)

```
Library-Report [authoring]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.
Library-Report [consumption]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.
Library-Report [authoring]: pause the grid. Oracle: executionTime / L LTS. Sentinel: pause returns before timestamp branch.
Library-Report [consumption]: change a report filter after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.
Library-Report [consumption]: change a selector after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.
Library-Report [consumption]: first Library open of a grid report. Oracle: unescaped {{time}}. Sentinel: no HTML-escape artifacts in visible time.
```

## `objects` named roles

```
["normal-grid"]
["normal-grid"]
["normal-grid"]
["filter-grid"]
["selector-grid"]
["normal-grid"]
```

## Skips bullet (Automation plan projection)

```
- `PR-13466` `iServer`: iServer is not Library; qa-wdio-author authors Library WDIO only
```

`## Skips` is rendered after `## Selected cases` only because a skip row exists. Skip prose is **not** in the extract `selected_cases` and is **not** part of `PLAN_DIGEST`. `--approve-plan` attests `contractDigest(contract)` (canonical contract JSON), not skip bullets.

GUID scan of the extract JSON: none.
