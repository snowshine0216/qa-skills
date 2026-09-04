---
title: Library Save Report as SQL View
type: operational
tags: [report, library, authoring, save, consumption, regression]
source: qa-plan-orchestrator/BCIN-9122
source_files: []
created_at: 2026-08-20T19:33:21.000Z
updated_at: 2026-08-31T08:22:49.698Z
status: reviewed
---



Library Save As for reports can persist Grid or SQL view (default Grid). A SQL-view save later opens in Library authoring SQL view, including list/search/recommendations/context-menu View, and the toolbar distinguishes Save (stay in authoring) from Save and View (consumption after a successful save).

## Key Facts

- Save As type selector in Library report authoring shows Grid and SQL only, default Grid. Saving as SQL persists so later Library View/Open treats the object as an SQL-view report.
- Landed Library View of a subtype-770 / SQL-view report uses an authoring URL with query flag `sv` (presence, not a specific value). Design-doc `?isSqlView=true` and consumption auto-redirect are not the shipped View contract (PR-24425).
- Context-menu Edit and Home Edit stay pause authoring without requiring `sv`. Context-menu View, list, search, and recommendations View of an SQL-view report open authoring SQL view via `sv`.
- Toolbar Save of a SQL-view report stays in authoring. Save and View navigates to consumption only after a successful host save (PR-1673, PR-1679, PR-24460). Invalid filter, missing saved id, and cancel of the certified-report warning must not look like a successful Save and View landing.
- Cube/subset create must not wipe SQL-view open state (BCIN-9464). Blank SQL-view template create is the BCIN-9481 fix. Pause-mode reopen into running SQL view remains residual BCIN-9529.
- Workstation Save As has no confirmed SQL-view type selector in this run; Developer still saves and runs SQL independently of Library Save As.
- Operator skipped UX/Figma. Do not add Figma layout scenarios. Keep cancel vs failed-save retry distinct. Multi-environment smoke must record Grid-default save and SQL save/reopen outcomes explicitly.

## Related

- [[capability-matrix-strategy-developer-3c7d32b2]]
- [[snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194]]
- [[report-editor-selectors]]

## Evidence

- `qa_plan_final.md` — BCIN-9122 plan: save, view/open, Save versus Save and View, residual defects, skip UX.
- `context/jira_issue_BCIN-9122.md` — AC-derived Grid/SQL default, SQL reopen, return to Grid; 26.09.
- `context/confluence_design_BCIN-9122.md` / `context/design_contracts_BCIN-9122.md` — Save As types, Home Open/Edit, consumption vs pause edit.
- `context/github_traceability_BCIN-9122.md` — PR-24383 Save As types, PR-24425 View `sv`, PR-1673/1679/24460 Save and View, PR-24408 subset/cube.
- `context/jira_related_issues_BCIN-9122.md` — BCIN-8258, BCFR-5874, BCIN-9464, BCIN-9481, BCIN-9529.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0