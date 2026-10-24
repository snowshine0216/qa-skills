# PILOT-1106 Run Order Verification

Status: approved
Owner: test driver · Release: pilot · Jira: PILOT-1106 · Design: no design · Component: Unknown

## Context
- Pilot run to verify Run order section parsing and execution with qa-test-run
- Uses local HTML fixture with counter state

## Assumptions
- Local browser can reach http://127.0.0.1:4173

## Scope
- In: Run order groups, parallel group dependencies, fixture notes
- Out: actual parallelism (pilot uses 1 lane)

## Risks
| Risk | Impact | Likelihood | Covered by |
| --- | --- | --- | --- |
| None | None | None | TC-01 |

## Coverage
| Source | Requirement | Cases |
| --- | --- | --- |
| Pilot | Group G1 setup | TC-01 |
| Pilot | Group G2 after G1 | TC-02, TC-03 |

## Run order
- G1: sequential
  - Fixtures: initialize shared counter, shared session setup
  - Cases: TC-01
- G2: parallel (after G1)
  - Fixtures: each lane increments independently
  - Cases: TC-02, TC-03

## Test objects
| Object | Kind | Status | Where / how to create | Used by |
| --- | --- | --- | --- | --- |
| counter-page | fixture | existing | Local HTML at http://127.0.0.1:4173 | TC-01, TC-02, TC-03 |

## Environment and data
- Environment: http://127.0.0.1:4173
- Build: local fixture
- Browsers: Chromium
- Data: browser localStorage (counter state)

## Cases
### Functional
#### Counter setup
##### TC-01 [P0] Initialize counter session (Local fixture / browser; automate: yes)
Pre: Open the fixture page; counter is at 0; session is initialized.
1. Verify the page loads and counter displays 0.
   → Counter displays 0.

#### Counter lanes
##### TC-02 [P0] Lane A increment (Local fixture / browser; automate: yes)
Pre: Counter session from TC-01 is ready; counter at 0.
1. Click **Increase**.
   → Counter displays 1.

##### TC-03 [P0] Lane B increment (Local fixture / browser; automate: yes)
Pre: Counter session from TC-01 is ready; counter at 0.
1. Click **Increase**.
   → Counter displays 1.

## Regression
- Reload page between lanes to verify persistence.

## Exit criteria
- All P0 cases pass (TC-01, TC-02, TC-03).
- Run order parsed correctly with 2 groups.
- No blockers on Run order section parsing.
