---
title: Seamless report editing state preservation
type: operational
tags: [report, library, authoring, save, prompt, navigation, regression, performance]
source: qa-plan-orchestrator/BCIN-9446
source_files: []
created_at: 2026-09-20T02:59:06.235Z
updated_at: 2026-09-20T11:32:26.008Z
status: reviewed
---



Seamless report editing in Library hands an executed report from consumption into Report Editor while preserving the user-visible context required to continue authoring. QA must exercise the handoff as a stateful workflow: prompt answers, selections, report layout and supported panels must survive; transitions must show progress; and closing, drilling, browser history, saving, and discarding must not leave stale state, incorrect ownership, or unintended dirty/save behavior.

## Key Facts

- Use prompted public reports with both object and element prompts: answer prompts, execute in Library, enter edit or change layout, retrieve data, and verify answers remain present without an unnecessary re-prompt.
- Test the full Library-to-Report-Editor handoff and return paths, including template-object prompt and I-Server paths. API or server evidence does not replace the client journey.
- A seamless edit that has had no additional manipulation should enter data-retrieval mode without marking the report dirty; drilling from that state must not show a save warning. Test a modified, dirty report separately.
- Preserve supported authoring context across the handoff, including the Page-by panel and content and supported report-outline expansion. Distinguish supported seamless preservation from the ordinary refresh behavior that does not retain outline state.
- Reports without prompts must not expose a usable prompt affordance. After a real drill-out target, Re-Prompt must be unavailable, while it remains available for ordinary prompted reports and contextual-link targets; include multi-level drill and drill-link-back paths.
- For Free Form SQL and Python SQL reports, Save As overwrite after seamless edit must complete while the editor remains usable with executed grid data.
- Long-running seamless transitions, especially for large reports, require a visible loading indicator rather than a blank page.
- Browser Back then Forward after seamless edit must reset stale switch state in a newly created resolve-only editor instance. Repeat the navigation and cover reports with and without selections.
- Closing an unsaved seamless edit of an already published Library report must preserve Library ownership and avoid erroneous Add to Library, bookmark, share, or subscribe state.
- Discard and re-entry after a sort manipulation must restore the appropriate post-clear-sort consumption state; record any cube or project-specific limitation separately from the general workflow.
- Keep known pre-existing behavior distinct from feature regressions: the template-object-prompt error reproduced in consumption mode, and the normal prompt issue after drill/return was explicitly not widened due to scope risk.

## Related

- [[report-editor-selectors]]
- [[library-save-report-as-sql-view-BCIN-9122]]
- [[session-timeout-handling]]

## Evidence

- `context/confluence_design_BCIN-9446.md` — seamless-edit design and expected Library-to-authoring behavior.
- `context/jira_issue_BCIN-9446.md` — feature scope and acceptance context.
- `context/jira_related_issues_BCIN-9446.md` — child-story coverage and regression evidence: BCIN-9439, BCFR-6240 through BCFR-6243, BCIN-9777, BCIN-9871, BCIN-9924, BCIN-9925, BCIN-9930, BCIN-9947, BCIN-9949, BCIN-9950, BCIN-9952, BCIN-9953, BCIN-9959, BCFR-6320, and BCFR-6333.
- `context/github_diff_BCIN-9446.md` and `context/github_raw_diff_BCIN-9446/` — implementation evidence for the Library, Report Editor, server, and Web Dossier changes.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0