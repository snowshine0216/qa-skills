# Automation plan — BCIN-9016

Feature: `BCIN-9016`
Suite slug: `report-execution`
Mode: `refactor`
Status: awaiting `--approve-plan`

`--approve-plan` attests the **canonical contract digest**, not these markdown bytes.

## Environment

| | |
|---|---|
| Env | `pq2sm` — `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| Primary user | `tqmsuser` |

## Selected cases

| id | purpose | objects | spec_path |
|---|---|---|---|
| `BCIN-9016_01` | Normal report first open uses a real execution timestamp | NormalReport1 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |
| `BCIN-9016_02` | Cache revisit retains Last Updated from the warmed JSON-cache path | NormalReport1 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |
| `BCIN-9016_03` | Consumption filter change preserves a real timestamp | NormalReport1 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |
| `BCIN-9016_04` | Page-by manipulation preserves Last Updated | AttributePageBy7 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |
| `BCIN-9016_05` | Subset report shows the cube-update timestamp | SubsetReportFromTimeProductRegionCube | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |
| `BCIN-9016_06` | Authoring filter alteration and consumption round trip | NormalReport1 | `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` |

### `BCIN-9016_01` — Normal report first open uses a real execution timestamp

Modes: `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Reset NormalReport1 to its known state
- Start a fresh Library session with no already-open report instance

Steps:

1. Action: Sign in as the primary user and open NormalReport1 in consumption mode
   Expected: The grid header, first data row, and footer settle
2. Action: Read the footer through the stable page-object getter and validate the shared footer oracle
   Expected: Footer shows rows, columns, and a valid localized Last Updated timestamp with no separate timestamp widget, Invalid Date, or Excel-epoch value

Cleanup:

- Leave NormalReport1 in its known reset state

Oracle references:

- `qa_plan_final.md#scenario-01`

### `BCIN-9016_02` — Cache revisit retains Last Updated from the warmed JSON-cache path

Modes: `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Complete BCIN-9016_01 so NormalReport1 has a warm Library JSON-cache path
- Capture the first-open footer timestamp

Steps:

1. Action: Return to Library without changing the report definition and reopen NormalReport1 on the warmed cache
   Expected: The grid and footer settle from the cached path
2. Action: Read the footer and compare Last Updated with the captured first-open stamp
   Expected: Last Updated remains present and valid; the footer never falls back to rows and columns only because the cached path was used

Cleanup:

- Do not alter the NormalReport1 definition during the cache revisit

Oracle references:

- `qa_plan_final.md#scenario-02`

### `BCIN-9016_03` — Consumption filter change preserves a real timestamp

Modes: `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Reset NormalReport1
- Record its initial footer text in consumption mode

Steps:

1. Action: Open NormalReport1 in consumption mode and apply an available report filter that changes the rendered result set
   Expected: The grid reflects the chosen filter after the result settles
2. Action: Read the footer again and validate the shared footer oracle against the recorded initial text
   Expected: Last Updated remains present, parseable, and outside the Excel epoch; the clock need not advance

Cleanup:

- Clear the consumption filter so NormalReport1 returns to its reset result set

Oracle references:

- `qa_plan_final.md#scenario-03`

### `BCIN-9016_04` — Page-by manipulation preserves Last Updated

Modes: `consumption`

Fixtures: `AttributePageBy7`

Preconditions:

- Reset AttributePageBy7
- Open it in consumption mode and capture the initial footer

Steps:

1. Action: Confirm the initial page-by selections, then change one page-by selection to a different known value
   Expected: Page-by selection and grid data both change and stabilize
2. Action: Read and validate the footer after the partial-document update
   Expected: Last Updated remains a valid localized timestamp after the incremental page-by action

Cleanup:

- Restore AttributePageBy7 page-by selections to the reset values

Oracle references:

- `qa_plan_final.md#scenario-04`

### `BCIN-9016_05` — Subset report shows the cube-update timestamp

Modes: `consumption`

Fixtures: `SubsetReportFromTimeProductRegionCube`

Preconditions:

- Reset SubsetReportFromTimeProductRegionCube
- Obtain the expected cube-update clock from a deterministic API or fixture metadata source before opening the report

Steps:

1. Action: Open SubsetReportFromTimeProductRegionCube in consumption mode and answer any prompt with its documented default
   Expected: The subset grid and footer settle
2. Action: Read Last Updated and compare it with the independently obtained cube-update clock
   Expected: Last Updated matches the cube-update clock within display precision and does not claim normal-report execution or JSON-cache generation time

Cleanup:

- Leave SubsetReportFromTimeProductRegionCube in its reset prompt and grid state

Oracle references:

- `qa_plan_final.md#scenario-05`

### `BCIN-9016_06` — Authoring filter alteration and consumption round trip

Modes: `authoring`, `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Confirm the primary user can edit NormalReport1
- Reset the report before the case and guarantee cleanup in finally/after-case handling

Steps:

1. Action: Open NormalReport1 in Library authoring mode, execute it, and validate Last Updated in the authoring footer
   Expected: Authoring footer shows a valid Last Updated timestamp before the filter change
2. Action: Alter a report filter using an existing report object, apply it, execute, and wait for the changed grid
   Expected: The grid changes and Last Updated remains a valid timestamp in authoring, not Invalid Date or the Excel epoch
3. Action: Leave authoring without persisting unintended shared-state changes, then open the same report in consumption mode and validate the footer
   Expected: Consumption of the restored report still shows Last Updated; the case covers Library authoring, not Workstation or BI Web

Cleanup:

- Restore the original report definition even when an assertion fails

Oracle references:

- `qa_plan_final.md#scenario-06`
- `qa_plan_final.md#AC18`

## Coverage reconciliation

| requirement_id | disposition | case_ids | evidence_refs / rationale |
|---|---|---|---|
| `qpo-sidecar-01` | `selected_case` | `BCIN-9016_01` |  |
| `qpo-sidecar-02` | `selected_case` | `BCIN-9016_02` |  |
| `qpo-sidecar-03` | `selected_case` | `BCIN-9016_03` |  |
| `qpo-sidecar-04` | `selected_case` | `BCIN-9016_04` |  |
| `qpo-sidecar-05` | `selected_case` | `BCIN-9016_05` |  |
| `qpo-sidecar-06` | `selected_case` | `BCIN-9016_06` |  |
| `qpo-sidecar-07` | `lower_level` |  | react-unit#zero-payload; react-unit#invalid-cache-time; Reusable Report Editor objects do not deterministically supply numeric-zero or invalid timestamp payloads to Library WDIO. |

## Bindings

**none** (existing constants)

## Declared changes

| path | action |
|---|---|
| `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js` | `modify` |
| `tests/wdio/pageObjects/report/ReportGrid.js` | `modify` |
| `tests/wdio/specs/regression/config/reportEditor/ReportExecution.config.xml` | `modify` |
| `tests/wdio/specs/regression/config/reportEditor/root.config.xml` | `modify` |

## Spec paths

- `tests/wdio/specs/regression/reportEditor/ReportExecution.spec.js`

## Config path

`tests/wdio/specs/regression/config/reportEditor/ReportExecution.config.xml`

## Local command

Config: `ReportExecution.config.xml`
Cases: `BCIN-9016_01`, `BCIN-9016_02`, `BCIN-9016_03`, `BCIN-9016_04`, `BCIN-9016_05`, `BCIN-9016_06`

## PR / CI identity

| | |
|---|---|
| Repository | `mstr-kiai/web-dossier` |
| Base | `m2021` |
| Head | `codex/bcin-9016-report-execution` |
| Title | `BCIN-9016; report execution Last Updated coverage` |
| Config file | `ReportExecution.config.xml` |

## Out of scope

This skill does not create objects or users.
