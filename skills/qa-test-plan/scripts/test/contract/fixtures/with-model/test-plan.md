# Derived elements on a report (fixture)
Owner: Unassigned · Release: Unknown · Jira: DEMO-152 · Design: no design · Component: Unknown
Status: skeleton

> New to this feature? Read [briefing.md](briefing.md) first. ★ in a case title marks a must-know or must-run case.

## Context
- Jira: synthetic fixture for the behavior-model briefing check; no product claim.
- Behavior model: [model/](model/) models the requirements as sourced, not the product; it lists the state combinations this plan covers and finds no defects by itself.

## Open questions
1. Does a derived element created after an unsaved, executed template change survive Save?

## Assumptions
- None.

## Scope
- In: derived elements created in the report editor.
- Out: dashboards.

## Risks
| Risk | Impact | Likelihood | Covered by |
|---|---|---|---|
| ⚠ A derived element added after an unsaved executed template change is lost on save | High | Unknown | TC-02 |

## Coverage
| Source | Requirement / risk | Cases |
|---|---|---|
| Synthetic AC | A derived element can be created in the report editor | TC-01 |
| Behavior model ([model/coverage.md](model/coverage.md)) | Every base × feature arrow maps to a case or Not tested | TC-01, TC-02 |

## Cases
### E2E
#### Create and save
- TC-01 [P1] Create a derived element on a saved report and save (Library Report / authoring; automate: no: fixture)
### Functional
- TC-02 [P1] ★ Create a derived element after an unsaved executed template change, then save (Library Report / authoring; automate: no: fixture)
### X-Func
- Not applicable: fixture.
### Error
- Not applicable: fixture.
### Regression
- Not applicable: fixture.
### Compatibility
- Not applicable: fixture.
### Security
- Not applicable: fixture.
### i18n
- Not applicable: fixture.
### Accessibility
- Not applicable: fixture.
### Performance
- Not applicable: fixture.
### Out of scope
- Not applicable: fixture.
