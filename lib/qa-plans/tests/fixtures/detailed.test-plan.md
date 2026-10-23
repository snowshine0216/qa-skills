# Test Plan: BCIN-8171 Library Report object browser shows object information

Status: detailed
Owner: xuyin · Release: 26.08 · Jira: BCIN-8171 · Design: <link or "no design">

<!-- PROTOTYPE for wayfinder ticket #1072. Snapshot 2 of 2: the same file after skeleton approval. Unchanged index sections are collapsed here; only what the detailed stage adds is shown in full. Throwaway. -->

## Context
_(unchanged)_

## Open questions
_(none left)_

## Assumptions

- Developer is the source of truth for type and owner labels.
- Performance with very large folders is not tested (no stated threshold).
- Column visibility is saved **per user, across all reports**. (Answered by xuyin, Q1.)
- Library only; Workstation is out of scope this release. (Answered by xuyin, Q2.)
- An unknown subtype shows the localized label "Unknown object type". (Answered by xuyin, Q3.)

## Scope · Risks · Coverage
_(unchanged)_

## Test objects

| Object | Kind | Status | Where / how to create | Used by |
| --- | --- | --- | --- | --- |
| `RPT_OB_CORE` | report | existing | `Shared Reports/QA/ObjectBrowser/RPT_OB_CORE` (inventory) | TC-01, TC-03, TC-08, TC-10, TC-12 |
| `FLD_OB_MIXED` | folder | to-create | Under `Public Objects/QA/ObjectBrowser`: ≥20 objects, at least 3 owners, mixed modified dates, one object with blank Owner | TC-01, TC-02, TC-04, TC-09 |
| `FLD_OB_EMPTY` | folder | to-create | Empty folder next to `FLD_OB_MIXED` | TC-08 |
| `FLD_OB_ALT` | folder | existing | `Public Objects/QA/ObjectBrowser/ALT` (inventory) | TC-04, TC-11 |
| `FLD_OB_TYPES` | folder | to-create (unverified) | One value prompt, one Python query report, one MDX cube with folder and dimension. **The Python query report recipe is unverified.** | TC-05, TC-06, TC-07, TC-13 |
| `usr_ob_author` | account | prerequisite | Env var `QA_USER_AUTHOR`; browse and filter rights | most |
| `usr_ob_limited` | account | prerequisite | Env var `QA_USER_LIMITED`; no access to `FLD_OB_ALT/Restricted` | TC-10, TC-11 |

Accounts, build and environment are prerequisites, not objects. Passwords are never written here.

## Environment and data

- Env: `https://<env>/MicroStrategyLibrary/`, build ≥ 26.08.0012, project Tutorial.
- Browsers: Chrome (latest), Edge (latest).
- Developer 26.08 on a Windows VM for TC-02.

## Cases

<!-- Same tree as the skeleton. Each case line becomes a block. Past 40 cases or ~600 lines, each category moves to cases/<category>.md and stays linked from here. -->

### E2E
#### Object selection journey
##### TC-01 [P0] Browse metadata, add an object, apply and run the report (Library Report / authoring; automate: yes)
Pre: signed in as `usr_ob_author`; `RPT_OB_CORE` open in authoring.
1. Open the object browser and go to `FLD_OB_MIXED`.
   → The grid shows Type, Owner, Modified, Access for every row.
2. Sort by Modified, descending.
   → The newest object is first; the sort arrow points down.
3. Add attribute `Category` to the report, click Apply, run.
   → The report runs with `Category`. Its Type and Owner in the browser are the same as before the add.

#### Developer parity
##### TC-02 [P0] Type and Owner match Developer for the same folder (Library + Developer / authoring; automate: no: needs Developer)
_(omitted in prototype)_

### Functional
#### Navigation state
##### TC-03 [P1] Parent sort comes back after opening an attribute's children (Library Report / authoring; automate: yes)
Pre: `RPT_OB_CORE` open; object browser on `FLD_OB_MIXED`.
1. Sort by Owner, ascending. Note the top row.
2. Open the child list of attribute `Category`, then go back.
   → Owner is still ascending, the same top row shows, and there is no second sort.

_(TC-04 to TC-07, TC-09, TC-10 omitted in prototype)_

#### Grid layout (UI responsive)
##### TC-08 [P1] Empty folder keeps full column headers after Tree → Flat (Library Report / authoring; automate: yes)
Pre: `RPT_OB_CORE` open.
1. Open `FLD_OB_EMPTY`; switch to Tree, then to Flat.
   → All four column headers are fully visible at normal width; nothing is cut off.

### X-Func
#### Filter qualification
##### TC-12 [P1] Filter on a midnight DateTime element runs correctly (Library Report / authoring + consumption; automate: yes)
Pre: `RPT_OB_CORE` open.
1. Select the day element `2026-07-01 00:00`, add it to the filter, apply and run.
   → It runs without error; the filter keeps `2026-07-01 00:00`; only that day's rows show.
2. Repeat with a Date-only element `2026-07-01`.
   → Same result.

### Error · Regression · Compatibility · Accessibility · Security · i18n · Performance · Out of scope
_(same tree as the skeleton; case blocks omitted in prototype)_

## Regression

Re-run: report editor object browser (list view), report filter qualification, Developer object browser smoke. WDIO: `specs/regression/reportEditor/objectBrowser/*`.

## Exit criteria

- All P0 cases pass; no open blocker or critical defects.
- Every P1 case has a result; any failure has a Jira defect or a recorded waiver.
- Every to-create object was created, re-opened to confirm it, and recorded in the inventory.

<!-- Approve by changing Status to approved. QA-Test bot runs only an approved plan. Optional: export to .xmind (Plan → Category → Subcategory → Case → step → expected). -->
