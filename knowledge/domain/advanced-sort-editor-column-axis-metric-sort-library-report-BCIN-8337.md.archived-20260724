---
title: Advanced Sort Editor — Column-Axis Metric Sort (Library Report)
type: domain
tags: [report, library, bi-web, metric-editor, authoring, regression, i18n, accessibility, workstation]
source: qa-plan-orchestrator/BCIN-8337
source_files: []
created_at: 2026-07-07T09:14:32.025Z
updated_at: 2026-07-07T09:14:32.025Z
status: draft
---


BCIN-8337 ("Advanced Sort Editor — Column-Axis Metric Sort") brings to the MicroStrategy Library web **Report** the ability to sort report rows by a **metric that lives on the column axis**, through the Advanced Sort Editor. It is web parity of the long-standing Developer/Workstation Report Editor > Data > Sorting behavior, gated to Library Report mode only for release 26.08. The substantive requirements live in the ticket's children — BCIN-9017 (implementation story) and BCIN-7389 (the customer parity ER from Bundesagentur für Arbeit, case CS1013982) — while BCIN-8337 itself carries an empty description. Because the change touches shared sort-editor backend code, the QA plan treats Report as the positive surface, Modern Grid in Dashboard/Dossier as a negative guardrail surface, and old Web as excluded, and layers in i18n (German locale) and accessibility coverage for the new selector UI.

## Key Facts

- **What ships:** Library web Report can sort rows by a metric on the column axis via the Advanced Sort Editor — parity of Developer/Workstation Report Editor > Data > Sorting. Target release 26.08.
- **Version skew to watch:** the customer full-parity ER (BCIN-7389, Bundesagentur für Arbeit, case CS1013982) targets 26.09, one release ahead of the 26.08 BCIN-8337 delivery.
- **Requirement provenance:** BCIN-8337 has an empty description; substance is in child BCIN-9017 (implementation) and BCIN-7389 (customer ER). 6 acceptance criteria (AC1–AC6) were derived from BCIN-7389; 40 testable design contracts (CT1–CT40) were extracted from the design doc.
- **Scope gate (design-authoritative):** feature is gated to Library Report mode only — a feature gate of `library-report check + 26.08 version check + include-column-metrics flag`. Modern Grid in Dashboard/Dossier and old Web are **explicitly excluded** this release ("maybe extend to modern grid, TBD"). Design scenario 5 asserts Dashboard/Dossier shows NO column-axis metric sort options.
- **Coverage reconciliation:** Report surface gets POSITIVE coverage. Modern Grid in Dashboard is covered as a NEGATIVE/guardrail surface (verify the feature is correctly absent). Dashboard positive coverage is recorded under Out of Scope.
- **Shared-backend regression is real:** the change touches shared sort-editor backend that the Report path uses — a new sort-editor bean-helper overload, an advanced-sort data transform, a shared advanced-sort-layout hierarchical-checkbox change, plus two document-controller null-safety crash guards. Shared-path regression risk exists even though the old-Web end-user surface is excluded.
- **Sort-key encoding (load-bearing):** the column-axis metric sort key encodes the metric GUID plus the row-element context, format `4!{metricGUID}!!!{rowElemList}!2`; the selector displays `{MetricName}; {rowDisplayPath}`.
- **Selector shape:** a **two-level selector** (metric → row-element context) appears when metrics sit on the column axis; a **flat dropdown** remains for metrics on the row axis (unchanged path).
- **Developer parity reference (sourced separately, not in the design doc):** Developer's Sorting dialog Columns tab exposes Sort By (metric), Criteria (which metric/intersection), Order (ascending/descending), and Total Position; ties fall through hierarchical keys to the default order; the sort persists on the report definition and takes precedence on re-execution — this grounds the Library save/round-trip requirement.
- **Guardrail (must-not-break):** existing "sort by column → attribute" already works and must remain untouched. The change is additive (a column-metrics unit builder) and is tested as a regression, not redesigned.
- **i18n + accessibility required:** the Advanced Sort Editor / two-level selector adds and changes UI strings, so German customer-locale i18n coverage and accessibility coverage (keyboard + screen reader) are mandated.
- **QA plan shape:** 67 scenarios across all 10 canonical layers; 16 fixtures — 9 report layouts (incl. degenerate, hierarchical, tie, and no-sort-data cases), 1 negative modern-grid dashboard, author + viewer users, German/English locale users, and 26.08 + pre-26.08 builds.
- **Known gap:** Figma frame capture was unavailable (Chrome had no remote-debug port), so the exact gesture that opens the Advanced Sort Editor is unverified against the design frames.

## Related

- [[capability-matrix-advanced-sort]]
- [[report-editor-selectors]]
- [[sortable-element-list-in-the-report-view-filter-editor-bcin-8211-BCIN-8211]]
- [[language-preference-requires-relogin]]

## Evidence

- qa-plan-orchestrator/BCIN-8337 — Confluence design doc (page 6441893983)
- design_contracts CT1–CT40 (extracted design contracts)
- Jira BCIN-8337 (parent, empty description), BCIN-9017 (implementation story), BCIN-7389 (customer ER, Bundesagentur für Arbeit, case CS1013982; AC1–AC6)
- developer_parity_research (Developer Sorting dialog Columns tab: Sort By / Criteria / Order / Total Position)
- figma_metadata (frame capture unavailable — no Chrome remote-debug port)