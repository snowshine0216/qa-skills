Feature QA Plan (<FEATURE_ID>)

## Pre-Requisites

Choose exactly one form. For fixtures, declare stable names, minimal shapes, and purposes. Otherwise write:

> No additional fixtures required — the feature exercises existing project objects.

## Common Setup

Include non-empty named `### CS-N Title` blocks only when two or more scenarios share an identical preamble. Write each block as the heading plus prose paragraphs, not nested bullets, so XMind shows the CS name only.

## Coverage Draft

Use top layer → cohesive subcategory → `* <P0-P3> Scenario title` → atomic action → observable outcome. Every scenario carries applicable `RISK-###` and lens IDs in an inline traceability comment.

- EndToEnd
    - Include no more than three journeys per feature surface: happy path, interruption, and recovery.
- Core Functional Flows
    - Cover each design surface and acceptance contract without replacing observable behavior with implementation prose.
- Error Handling / Recovery
    - Disposition bounded latency, failure, retry, restart, queue pressure, loss, duplication, deadlock, and recovery.
- Regression / Known Risks
    - Disposition mutation effectiveness, exploratory evidence, analytics readiness, canary monitoring, rollback, and historically fragile behavior.
- Compatibility
    - Disposition routes, clients, deployment/version pairs, empty/populated states, legacy History List paths, and serialization boundaries.
- Security
    - Cover privilege, authorization, tenant, and sensitive-data boundaries, or give a source-backed exclusion.
- i18n
    - Cover every changed client-specific string, translated locale, and fallback behavior, or give a source-backed exclusion.
- Accessibility
    - Cover keyboard, focus, semantic announcement, contrast, and primary control operation, or give a source-backed exclusion.
- Performance / Resilience
    - Cover evidence-backed budgets or qualitative no-stall/no-blank/no-duplicate-control resilience; never invent a number.
- Out of Scope / Assumptions
    - Record cohesive executable exclusions, evidence gaps, and not-applicable lens decisions with reasons and source refs.

- Platform
    - Disposition Workstation and applicable iOS/Android surfaces.
- Upgrade
    - Disposition the supported version boundary.
- UI Responsive
    - Disposition mobile and tablet view where UI applies.
- Pendo
    - Record approved analytics events or an explicit no-tracking decision; never include recipient, subject, or note values.

## Coverage Lens Dispositions

| lens_id | status | scenario_or_exclusion | reason | source_refs |
|---|---|---|---|---|

Every approved lens appears exactly once. Status is `covered` or `not_applicable`; `not_applicable` requires a source-backed reason under Out of Scope / Assumptions.

## Source Traceability Audit

| source_family | disposition | scenario_or_exclusion_refs |
|---|---|---|

Include exactly Jira, Confluence, GitHub/PR, Figma, wiki, and XF.

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
|---|---|---|---|---|---|

Every chain segment is a verbatim scenario title. Join segments with Unicode `→`; use `—` plus a justification when a chain does not apply.
