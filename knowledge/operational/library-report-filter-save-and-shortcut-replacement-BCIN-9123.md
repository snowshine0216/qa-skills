---
title: Library report-filter save and shortcut replacement
type: operational
tags: [library, report-filter, authoring, save, prompt, selector, session, i18n, security, regression, accessibility]
source: qa-plan-orchestrator/BCIN-9123
source_files: []
created_at: 2026-09-20T02:50:42.557Z
updated_at: 2026-09-20T11:32:26.008Z
status: reviewed
---



Library authoring can save a report filter as a reusable standalone filter, with optional replacement of the original report filter by a shortcut. QA should prove that saved predicate and prompt state survives reuse, while treating replacement availability, session recovery, localization, and filter-detail readability as separate observable contracts.

## Key Facts

- Exercise the Library report-filter panel and save dialog through standalone-object creation, persistence, and reuse in another report; confirm the saved predicate and prompt semantics are readable and executable after reuse.
- Test prompted and nested-prompt filters separately. Removing an embedded filter and adding a previously answered nested-prompt standalone filter has caused apply or re-prompt failures from stale prompt instances.
- For shortcut replacement, test a prompted mixed filter with answered, empty, and unanswered number prompts. Saving may succeed while Apply fails if an empty number answer is serialized as `{}` without Lean's required polymorphic `pmt` value.
- Persist the user's replacement-checkbox choice across later openings of the save dialog.
- Gate shortcut replacement on the object-browser privilege. A restricted user must not be offered the option; Library replacement behavior must also follow the approved parity rule with Desktop.
- After session expiry during save, direct the user through a readable login or save-error path and return them to authoring after authentication; never render an `[object Object]` modal.
- Verify filter-detail affordances independently: complex-filter help content must be reachable through its supported trigger, excluded-element lists must follow the documented parity limitation, and clipped prompt details need a usable hover or keyboard-accessible treatment if a remedy is adopted.
- Under a non-English language preference, a failed saved-filter-definition load must use the localized UI error rather than expose raw server text.

## Related

- [[library-save-report-as-sql-view-BCIN-9122]]
- [[report-editor-selectors]]
- [[session-timeout-handling]]
- [[language-preference-requires-relogin]]

## Evidence

- `sources/context/jira_related_issues_BCIN-9123.md`: BCGM-9488 and BCIN-9696 define the service and Library save journeys; BCFR-6312, BCFR-6315, BCGM-9699, BCIN-9888, BCIN-9893, BCIN-9896, BCIN-9914, BCIN-9962, BCIN-9963, BCIN-9964, and BCIN-9969 supply the regression and product-parity observations.
- `sources/context/confluence_design_BCIN-9123.md` and `sources/context/github_diff_BCIN-9123.md`: design and implementation evidence named in the frozen source snapshot.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0