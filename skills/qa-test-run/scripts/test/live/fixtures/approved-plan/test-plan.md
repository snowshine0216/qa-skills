# DEMO-1086 Counter fixture

Status: approved
Owner: synthetic test data · Release: fixture · Jira: DEMO-1086 · Design: no design

## Context
- Synthetic local acceptance fixture for qa-test-run resumption.

## Open questions
- None.

## Assumptions
- A local browser can open the static fixture page.

## Scope
- In: increment and reset actions, including browser reload persistence.
- Out: product behavior and authentication.

## Risks
| Risk | Impact | Likelihood | Covered by |
| --- | --- | --- | --- |
| None | None | None | TC-01 |

## Coverage
| Source | Requirement / risk | Cases |
| --- | --- | --- |
| Synthetic fixture | Increase and persist count | TC-01 |
| Synthetic fixture | Reset count | TC-02 |

## Test objects
| Object | Kind | Status | Where / how to create | Used by |
| --- | --- | --- | --- | --- |

## Environment and data
- Env: http://127.0.0.1; build: local fixture; browser: Chromium; data: browser localStorage.

## Cases
### Functional
#### Counter
##### TC-01 [P0] Increase count and retain it after reload (Local fixture / browser; automate: yes)
Pre: Open the local fixture page; count is 0.
1. Click **Increase**.
   → Count displays 1.
2. Reload the page.
   → Count still displays 1.
##### TC-02 [P0] Reset the saved count (Local fixture / browser; automate: yes)
Pre: Open the local fixture page with count 1.
1. Click **Reset**.
   → Count displays 0.
2. Reload the page.
   → Count still displays 0.

## Regression
- Repeat both fixture cases from a fresh browser context.

## Exit criteria
- Both P0 cases pass with visible evidence.
