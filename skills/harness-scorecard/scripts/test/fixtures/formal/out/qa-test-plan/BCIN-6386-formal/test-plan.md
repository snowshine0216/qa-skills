# BCIN-6386-formal test plan ("x" button in the report editor, with the behavior model)

Status: skeleton

## Context
- Blind to the old plan: output/qa-test-plan/BCIN-6386/ was not read before the skeleton freeze.
- Owner review minutes: 25 (skeleton gate).

## Open questions
- Q1 Does "Remove from report" on a metric used by a threshold also drop the threshold?
- Q2 Is the setting read once per editor session or on every "x" click?
- Q3 Does Undo restore an object removed from the report?
- Q4 The model breaks `INV_XRemovesOnlyFromGrid` when the setting changes mid-edit: which value wins?
- Q5 Does report mode offer "x" to users with privilege 219 only?

## Cases

### Functional
#### TC-01 "x" removes from the grid only
#### TC-07 Report mode "x" with "Remove from report"
