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

- Reset NormalReport1 to its known state with resetReportState under tqmsuser
- Start a fresh Library session with no already-open report instance
- Use the standard Library desktop window size from setWindowSize(browserWindow)

Steps:

1. Action: Sign in as tqmsuser and open NormalReport1 in consumption with libraryPage.openReportByUrl
   Expected: The grid header, first data row, and existing bottom footer settle with no new timestamp widget
2. Action: Read the footer through a stable page-object getter on ReportGrid (getReportFooter / Last Updated text), not a spec-level selector or poll
   Expected: Footer shows row count, column count, and a localized Last Updated date-and-time with no raw string key, Invalid Date, HTML-escaped punctuation, or Excel-epoch 1899-12-30 value

Cleanup:

- Leave NormalReport1 in its known reset state

Oracle references:

- `qa_plan_final.md#scenario-01`
- `qa_plan_final.md#scenario-04`
- `qa_plan_final.md#scenario-09`
- `qa_plan_final.md#scenario-12`

### `BCIN-9016_02` — Cache revisit retains Last Updated from the warmed JSON-cache path

Modes: `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Complete BCIN-9016_01 so NormalReport1 has a warm Library JSON-cache path
- Capture the first-open footer timestamp before returning to Library

Steps:

1. Action: Return to Library without changing the report definition and reopen NormalReport1 on the warmed cache
   Expected: The grid and footer settle from the cached path
2. Action: Read the footer and compare Last Updated with the captured first-open stamp
   Expected: Last Updated remains present and parseable; the footer never falls back to rows and columns only because the live execution clock is absent (closed BCIN-9488)

Cleanup:

- Do not alter the NormalReport1 definition during the cache revisit

Oracle references:

- `qa_plan_final.md#scenario-05`
- `qa_plan_final.md#scenario-24`

### `BCIN-9016_03` — Consumption filter change preserves a real timestamp

Modes: `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Reset NormalReport1
- Open it in consumption and record the initial footer Last Updated text

Steps:

1. Action: Apply an available report filter or selector with existing ReportFilter APIs so the rendered result set changes
   Expected: The grid reflects the chosen filter after the result settles; a spinner disappearing is not the settle signal
2. Action: Read the footer again and validate the shared Last Updated oracle against the recorded initial text
   Expected: Last Updated remains a real formatted clock beside row and column counts; the stamp is not empty and is not 1899-12-30; the clock need not advance

Cleanup:

- Clear the consumption filter so NormalReport1 returns to its reset result set

Oracle references:

- `qa_plan_final.md#scenario-03`
- `qa_plan_final.md#scenario-18`
- `qa_plan_final.md#scenario-25`

### `BCIN-9016_04` — Page-by manipulation preserves Last Updated

Modes: `consumption`

Fixtures: `AttributePageBy7`

Preconditions:

- Reset AttributePageBy7
- Open it in consumption and capture the initial footer and page-by selections (2015 & 2016 = 2016 - 2015, Category = Books)

Steps:

1. Action: Change one page-by selection with reportPageBy.changePageByElement to a different known value
   Expected: Page-by selection and grid data both change and stabilize after the partial-document update
2. Action: Read and validate the footer after the page-by change
   Expected: Last Updated remains a valid localized timestamp; passing first open alone does not satisfy this case

Cleanup:

- Restore AttributePageBy7 page-by selections to the reset values

Oracle references:

- `qa_plan_final.md#scenario-17`

### `BCIN-9016_05` — Subset report shows the cube-update timestamp

Modes: `consumption`

Fixtures: `SubsetReportFromTimeProductRegionCube`

Preconditions:

- Reset SubsetReportFromTimeProductRegionCube
- Obtain the expected cube-update clock from a deterministic API or fixture metadata source before opening the report

Steps:

1. Action: Open SubsetReportFromTimeProductRegionCube in consumption and answer any prompt with its documented default
   Expected: The subset grid and footer settle
2. Action: Read Last Updated and compare it with the independently obtained cube-update clock
   Expected: Last Updated matches the cube-update clock within display precision and does not claim normal-report execution or JSON-cache generation time

Cleanup:

- Leave SubsetReportFromTimeProductRegionCube in its reset prompt and grid state

Oracle references:

- `qa_plan_final.md#scenario-06`

### `BCIN-9016_06` — Authoring filter alteration and consumption round trip

Modes: `authoring`, `consumption`

Fixtures: `NormalReport1`

Preconditions:

- Confirm tqmsuser can edit NormalReport1
- Reset the report before the case and guarantee cleanup in finally/after-case handling

Steps:

1. Action: Open NormalReport1 with libraryPage.editReportByUrl, execute it, and validate Last Updated in the authoring footer
   Expected: Authoring shows Last Updated in the existing bottom bar as a formatted date and time beside row and column counts
2. Action: Alter a report filter with existing ReportFilterPanel APIs using an existing report object, apply it, execute, and wait for the changed grid
   Expected: The grid changes and Last Updated remains a valid timestamp in authoring, not Invalid Date or the Excel epoch
3. Action: Leave authoring without persisting unintended shared-state changes, then open the same report in consumption and validate the footer
   Expected: Consumption of the restored report still shows Last Updated; the case covers Library authoring, not Workstation or BI Web

Cleanup:

- Restore the original report definition with resetReportState even when an assertion fails

Oracle references:

- `qa_plan_final.md#scenario-19`

## Coverage reconciliation

| requirement_id | disposition | case_ids | evidence_refs / rationale |
|---|---|---|---|
| `req_3b316d2c` | `selected_case` | `BCIN-9016_01` |  |
| `req_9c8938a7` | `deferred` |  | Pause hide/restore has existing ReportToolbar.switchToPauseMode and reportPage.isInPauseMode APIs, but it is outside the approved six-case WDIO depth (first-open, cache, filter, page-by, subset, authoring). Keep as a follow-on case rather than silent E2E coverage. |
| `req_d390e205` | `selected_case` | `BCIN-9016_03` |  |
| `req_11d8b813` | `selected_case` | `BCIN-9016_01` |  |
| `req_50da426e` | `selected_case` | `BCIN-9016_02` |  |
| `req_4d725a60` | `selected_case` | `BCIN-9016_05` |  |
| `req_0705fc49` | `deferred` |  | Report Editor constants have no named snapshot-grid object to reuse; snapshot save-time cannot be a WDIO case until an existing snapshot fixture is identified. |
| `req_3ba0e973` | `lower_level` |  | react-report-editor#prefer-executionTime; PR-1676; Reusable Report Editor objects do not independently expose a live execution clock and a distinct JSON cache generation clock in one WDIO open. |
| `req_49c0f2d2` | `selected_case` | `BCIN-9016_01` |  |
| `req_9bb017fb` | `lower_level` |  | react-report-editor#formatExecutionTime-absent; PR-1676; Reusable Report Editor objects do not deterministically omit both the live execution clock and JSON cache generation time. |
| `req_cfb3bbda` | `lower_level` |  | react-unit#zero-payload; PR-1696; Reusable Report Editor objects do not deterministically supply a numeric-zero last-update payload to Library WDIO. |
| `req_c425e47e` | `selected_case` | `BCIN-9016_01` |  |
| `req_07de6e3f` | `lower_level` |  | react-report-editor#formatExecutionTime-invalid; PR-1676; Reusable Report Editor objects do not deterministically supply empty, null, or unparsable last-update payloads to Library WDIO. |
| `req_5dd5acb1` | `lower_level` |  | react-report-editor#formatExecutionTime-unix-number; PR-1676; Unix-number L LTS formatting is owned by formatExecutionTime; WDIO cannot isolate input-type arms on reused Report Editor objects. |
| `req_184c7fba` | `lower_level` |  | react-report-editor#formatExecutionTime-numeric-string; PR-1676; Numeric-string clock formatting is owned by formatExecutionTime; no Report Editor object isolates this input arm. |
| `req_cdf24396` | `lower_level` |  | react-report-editor#formatExecutionTime-datetime-string; PR-1676; YYYY-MM-DD HH:mm:ss clock formatting is owned by formatExecutionTime; no Report Editor object isolates this input arm. |
| `req_73103f06` | `selected_case` | `BCIN-9016_04` |  |
| `req_517151a5` | `selected_case` | `BCIN-9016_03` |  |
| `req_538a9f6b` | `selected_case` | `BCIN-9016_06` |  |
| `req_a1670950` | `lower_level` |  | react-report-editor#doc-view-slice-nullish; PR-1696; PR-1697; A nullish bulk-update payload cannot be forced through reused Report Editor filter objects; the reducer ?? preserve is unit-level. |
| `req_d705eac3` | `lower_level` |  | react-report-editor#doc-view-slice-invalid-cache; PR-1697; An 1899-12-30 or non-finite page-cache time cannot be injected through reused Report Editor filter objects; keep the user-visible filter preserve on BCIN-9016_03. |
| `req_b9eee82f` | `lower_level` |  | server-json#execution-time-serialization-fail-closed; PR-13466; Fail-closed execution-time serialization is a server JSON save path, not a Library footer procedure on reused Report Editor objects. |
| `req_775a31da` | `out_of_scope` |  | Confluence §5.2 and §3.3.2 are empty; no matched PR adds retry, restart, or queue-pressure oracles. Do not invent them as WDIO cases. |
| `req_d9cfbf55` | `selected_case` | `BCIN-9016_02` |  |
| `req_e6293f6e` | `selected_case` | `BCIN-9016_03` |  |
| `req_8711d8ad` | `selected_case` | `BCIN-9016_01`, `BCIN-9016_03`, `BCIN-9016_04` |  |
| `req_982e2eb3` | `selected_case` | `BCIN-9016_01`, `BCIN-9016_03`, `BCIN-9016_04` |  |
| `req_e50b2fd8` | `deferred` |  | AC9 is a time-boxed exploration budget, not a single WDIO procedure. Fresh/cache, filter, page-by, and subset are selected cases; snapshot, pause, timezone, and parse/invalid-cache have their own coverage_map rows. |
| `req_a9f39f78` | `out_of_scope` |  | Owner, closed-defect, and DOC-924 documentation-lag binding is release-governance record-keeping, not a Library WDIO footer procedure. |
| `req_3623541f` | `selected_case` | `BCIN-9016_01` |  |
| `req_4cfe69f4` | `lower_level` |  | react-report-editor#doc-view-slice-invalid-cache; PR-1696; ENV_M2021_LIBRARY is a version-pair oracle, not a second EndToEnd surface. The m2021 invalid-time landing stays at the reducer, not a second WDIO suite. |
| `req_d463668a` | `lower_level` |  | react-report-editor#doc-view-slice-invalid-cache; PR-1697; 26.09 invalid page-cache ignore is the PR-1697 reducer arm. User-visible filter preserve is BCIN-9016_03; injecting invalid cache time has no Report Editor fixture. |
| `req_3edd0044` | `selected_case` | `BCIN-9016_01`, `BCIN-9016_03`, `BCIN-9016_04` |  |
| `req_63c1ff8e` | `out_of_scope` |  | Dashboards, documents, BI Web, Workstation, History List, iOS, and Android native clients are out of this Library-Report WDIO execution. |
| `req_c5888e56` | `selected_case` | `BCIN-9016_01` |  |
| `req_bed4419d` | `out_of_scope` |  | No dedicated XSS or cross-tenant oracle is specified. Visible-time HTML-entity checks live under the first-open footer oracle, not an invented injection suite. |
| `req_d4cbf493` | `deferred` |  | The Report Execution suite has no existing browser-timezone launch helper. America/New_York versus Asia/Tokyo remains a separate oracle from language-pack L LTS and needs a follow-on capability. |
| `req_522069f8` | `selected_case` | `BCIN-9016_01` |  |
| `req_41c49078` | `selected_case` | `BCIN-9016_01` |  |
| `req_103135d3` | `lower_level` |  | PR-16537; Catalan, Norwegian, Slovak, Czech, and Maltese language-pack resolution is i18n coverage. Report Execution has no locale-switch cases for those languages under tqmsuser. |
| `req_900b2424` | `deferred` |  | No accessibility-snapshot helper exists on the report footer page objects. Last Updated as real text in an a11y snapshot is a follow-on case, not silent E2E coverage. |
| `req_100ff03a` | `deferred` |  | Report Execution has no existing keyboard-focus walk of the report footer. Focus enter/leave without trap is a follow-on case. |
| `req_3817d630` | `deferred` |  | Pause/resume assistive-technology distinguishability depends on the deferred pause case and on an accessibility snapshot helper that the Report Execution suite does not currently expose. |
| `req_73b06346` | `out_of_scope` |  | Jira Performance is N/A and Confluence §3.3.2 is empty. Do not invent a response-time or no-stall numeric budget as a WDIO case. |
| `req_25ef9a15` | `deferred` |  | Report Editor constants have no named Android MobileManage-folder grid to reuse. AC17 Library consumption of that folder cannot be authored without creating objects. |
| `req_5ca126ac` | `selected_case` | `BCIN-9016_01` |  |
| `req_fd7403f9` | `selected_case` | `BCIN-9016_01` |  |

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
| Title | `BCIN-9016; add Library grid Last Updated coverage` |
| Config file | `ReportExecution.config.xml` |

## Out of scope

This skill does not create objects or users.
