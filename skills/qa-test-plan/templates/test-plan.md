# <Feature title>
Owner: <name> · Release: <release> · Jira: <KEY> · Design: <link or no design> · Component: <Jira component or Unknown>
Status: skeleton

> New to this feature? Read [briefing.md](briefing.md) first: 2-minute primer, must-know list, what to align with developers, and risks. ★ in a case title marks a must-know or must-run case.

## Context
- Jira: <issue and sections read>
- Comments / linked issues: <sources read, or none found>
- Design / Figma: <sources read, no design, or open question>
- Other sources: <knowledge or capability sources read>

## Open questions
1. <one decision needed; ask owner one at a time. Keep the number when it moves to Assumptions as `Qn`>

## Assumptions
- <Qn (topic): answer — supplied by owner, date; or none>

## Scope
- In: <feature behavior supported by sources>
- Out: <explicit boundary, or question if unknown>

## Risks
| Risk | Impact | Likelihood | Covered by |
|---|---|---|---|
| ⚠ <top risk, also listed in the briefing> | <impact> | <likelihood> | TC-01 |
| <risk> | <impact> | <likelihood> | TC-01 |

## Coverage
| Source | Requirement / risk | Cases |
|---|---|---|
| <AC, linked defect, or risk> | <short statement> | TC-01 |
| Behavior model ([model/coverage.md](model/coverage.md)); delete this row when the plan has no model | Every base × feature arrow maps to a case or Not tested | <cases named in model/coverage.md> |

## Cases
### E2E
#### <journey>
- TC-01 [P1] <case title> (<surface> / <authoring or consumption>; automate: no: <reason>)
#### Responsive UI
- TC-02 [P2] Review responsive UI coverage (<surface> / consumption; automate: no: edit for target viewports)
### Functional
- TC-03 [P2] Review Pendo coverage (<surface> / consumption; automate: no: edit for tracking requirement)
### X-Func
- Not applicable: <reason>
### Error
- Not applicable: <reason>
### Regression
- TC-04 [P2] Review Upgrade coverage (<surface> / consumption; automate: no: edit for upgrade scope)
### Compatibility
- TC-05 [P2] Review Platform coverage (<surface> / consumption; automate: no: edit for supported clients)
### Security
- Not applicable: <reason>
### i18n
- Not applicable: <reason>
### Accessibility
- Not applicable: <reason>
### Performance
- Not applicable: <reason>
### Out of scope
- Not applicable: <reason>

For the skeleton, use global `TC-01` IDs and one line per case. Keep Component sourced or `Unknown`, every empty category reasoned, and Coverage references valid. Keep within 60 lines plus 1.5 lines per case. Use the coverage and surfaces guides; add only evidence-backed checks. Set `Status: skeleton` and stop for owner review.

Leave the detailed-stage sections below untouched until the owner approves the skeleton. Answers to open questions must name who supplied them when moved to Assumptions.

## Run order

Optional. When parallelism matters: groups `G1..Gn`, each with mode (parallel/serial/sequential) and dependency (after: Gx). List shared fixtures (created once, read-only) vs per-lane copies; list case IDs per group. `qa-test-run` consumes it: default 4 lanes, max 5. Absent = 1 lane.

- G1: sequential
  - Fixtures: <setup shared fixtures once; list which stay read-only vs which each lane copies>
  - Cases: TC-01, TC-02
- G2: parallel (after G1)
  - Fixtures: <each lane sets up independently; or shares state>
  - Cases: TC-03, TC-04

## Test objects

| Object | Kind | Status | Where / how to create | Used by |
| --- | --- | --- | --- | --- |
| `<stable name>` | <kind> | <existing / to-create / to-create (unverified) / prerequisite> | <inventory location and verified capabilities, recipe and verification need, or prerequisite> | TC-01 |

## Environment and data

- Environment: <URL or name>
- Build: <version or range>
- Browsers: <browser and version>
- Data: <objects, records, and setup>

## Detailed case format

Keep one block for every case-list ID. Include the setup, ordered action, and observable result. Write each variation as a repeatable step.

##### TC-01 [P1] <case title> (<surface> / <mode>; automate: no: <reason>)
Pre: <starting state and prerequisites>.
1. <perform an action>.
   → <observable expected result>.
2. Repeat with <variation>.
   → <expected result for the variation>.

Above 40 cases or about 600 lines, replace category blocks in this file with links to `cases/<category>.md`; the linked file contains the category heading and its blocks. Keep all index sections below in this file. Each case ID and block appears once.

## Regression

- Re-run: <neighbouring behavior or suite>
- <additional regression scope or reason none applies>

## Exit criteria

- All P0 cases pass; no open blocker or critical defect.
- Every P1 case has a result; failures have a defect or recorded waiver.
- Every to-create object is created, reopened, and recorded in the inventory.

When the detailed reader accepts the plan, set `Status: detailed` and stop for owner review. The owner alone opens execution by setting `Status: approved`.
