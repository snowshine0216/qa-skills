# <Feature title>
Owner: <name> · Release: <release> · Jira: <KEY> · Design: <link or no design> · Component: <Jira component or Unknown>
Status: skeleton

## Context
- Jira: <issue and sections read>
- Comments / linked issues: <sources read, or none found>
- Design / Figma: <sources read, no design, or open question>
- Other sources: <knowledge or capability sources read>

## Open questions
- <one decision needed; ask owner one at a time>

## Assumptions
- <answer — supplied by owner; or none>

## Scope
- In: <feature behavior supported by sources>
- Out: <explicit boundary, or question if unknown>

## Risks
| Risk | Impact | Likelihood | Covered by |
|---|---|---|---|
| <risk> | <impact> | <likelihood> | TC-01 |

## Coverage
| Source | Requirement / risk | Cases |
|---|---|---|
| <AC, linked defect, or risk> | <short statement> | TC-01 |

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

For a case, replace its placeholder with a single line. Keep the default choices for Platform, Upgrade, UI Responsive (when the feature has UI), and Pendo (when user-facing) unless evidence makes one inapplicable; edit each default to fit the feature and explain any omission.

Before presenting, check that all `TC-` references in Coverage name a listed case; every empty category has a concrete `Not applicable: <reason>`; questions remain visible; and scope, risks, cases, and sources agree. Keep the complete skeleton at or below 60 lines plus 1.5 lines per case.
