# Right-to-Left (RTL) language support in Modern Grid
Owner: Unassigned · Release: Unknown · Jira: BCIN-3878 · Design: Open question · Component: Unknown
Status: skeleton

> New to this feature? Read [briefing.md](briefing.md) first. ★ in a case title marks a must-know or must-run case.

## Context
- Jira: supplied planning notes — feature description and stated acceptance criterion
- Comments / linked issues: planning notes report no linked issues
- Design / Figma: not present in supplied context
- Other sources: #1080/#1082 contract and #1082 planning notes

## Open questions
1. Is there a design document or no design, and which Figma file or frames apply?
2. Does this port a legacy grid surface? If yes, which capability matrix applies?
3. Is Library-Dashboard-ModernGridViz consumption the intended surface/mode? It is proposed, not confirmed by the supplied Jira notes.
4. What observable RTL behavior is required beyond direction following the data locale?

## Assumptions
- None. The supplied notes say the data locale controls RTL; exact rendering details remain unknown.

## Scope
- In: Modern Grid direction follows the data locale for Hebrew/Arabic users.
- Proposed case surface: Library-Dashboard-ModernGridViz consumption; owner confirmation is open.
- Out: Other surfaces and detailed visual behavior are unspecified pending owner input.

## Risks
| Risk | Impact | Likelihood | Covered by |
|---|---|---|---|
| ⚠ Thin acceptance detail may leave RTL behavior ambiguous | Unknown | Unknown | TC-01, TC-02, TC-03 |

## Coverage
| Source | Requirement / risk | Cases |
|---|---|---|
| Supplied feature acceptance criterion | Direction is controlled by data locale | TC-01, TC-02, TC-03 |
| Risk | Confirm exact visible RTL behavior with owner | TC-01, TC-02, TC-03, TC-04 |

## Cases
### E2E
#### Render grid for an RTL data locale
- TC-01 [P1] Check the Modern Grid journey with a Hebrew or Arabic data locale (Library-Dashboard-ModernGridViz / consumption; automate: no: design and exact oracle are open)
#### Responsive UI
- TC-07 [P2] Review responsive UI coverage with owner (Library-Dashboard-ModernGridViz / consumption; automate: no: target viewport is unconfirmed)
### Functional
#### Data locale
- TC-02 [P1] Verify grid direction follows the selected data locale (Library-Dashboard-ModernGridViz / consumption; automate: no: exact locale setup is unknown)
#### Pendo
- TC-08 [P2] Review Pendo coverage with owner (Library-Dashboard-ModernGridViz / consumption; automate: no: tracking requirement is unconfirmed)
### X-Func
- Not applicable: no interaction pattern is evidenced by the supplied feature context; recheck applicable knowledge articles during full planning.
### Error
- Not applicable: no error behavior is stated in the supplied feature context.
### Regression
- TC-04 [P1] Check an existing locale-control behavior after the change (Library-Dashboard-ModernGridViz / consumption; automate: no: linked defects and baseline behavior need confirmation)
#### Upgrade
- TC-06 [P2] Review upgrade coverage with owner (Library-Dashboard-ModernGridViz / consumption; automate: no: upgrade scope is unconfirmed)
### Compatibility
- TC-05 [P2] Review platform coverage with owner (Library-Dashboard-ModernGridViz / consumption; automate: no: supported platform is unconfirmed)
### Security
- Not applicable: no access-control change is described.
### i18n
- TC-03 [P1] ★ Confirm Hebrew/Arabic data locale produces the required RTL direction (Library-Dashboard-ModernGridViz / consumption; automate: no: exact visual oracle is open)
### Accessibility
- Not applicable: no accessibility behavior is described; assess once design is available.
### Performance
- Not applicable: no performance requirement or threshold is supplied.
### Out of scope
- Not applicable: no additional boundary is confirmed; other surfaces remain an open scope question.
