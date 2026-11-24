# BCIN-6386 test plan ("x" button in the report editor)

Status: approved

## Context
- Approved by the owner on 2026-11-18 (fixture trimmed from the real plan).

## Open questions
- Alignment row 3 stays provisional by owner decision (Q13); not blocking.

## Assumptions
- Q7 (entry points): standard report entry points only.
- Q8 (privileges): users with 219 but not 70/73 lose the "x" in report mode.

## Cases

### Functional
#### TC-01 "x" removes the object from the grid when the setting is "Remove from grid"
#### TC-02 "x" removes the object from the report when the setting is "Remove from report"
#### TC-06 A changed setting is picked up after a page refresh
