# Standard QA Checklist

Defines the always-required top-layer stub sections that must appear in every QA plan
for `user_facing` features, regardless of whether source evidence (Jira, Confluence,
GitHub) explicitly describes them. These sections ensure the QA team knows to test
standard areas on every release.

## Applicability

Apply this checklist when the feature classification is `user_facing`.
Skip for `non_user_facing` (backend-only, infrastructure, SDK-only) features.

## Required Sections

| Section | Minimum Sub-items | Condition |
|---------|-------------------|-----------|
| `Platform` | `Workstation` (always); `iOS` and `Android` when mobile-applicable | Always for user_facing |
| `Upgrade` | Version-range stub referencing the release version (e.g., `pre26.04`) | Always for user_facing |
| `UI Responsive` | `Mobile View`, `Tablet View` | When the feature has UI |
| `Pendo` | `Analytics Tracking Verification` | Always for user_facing |

## Stub Format

Stub sections may contain only sub-item labels without `<P1>/<P2>` scenario chains.
Evidence-backed expansion into full scenarios is preferred when evidence is available,
but a stub is sufficient when evidence does not cover the area.

When evidence does not cover a checklist area, collapse the stub to a single
`not applicable — <reason>` line rather than an empty scenario stub.

```
- Platform
    * Workstation
    * iOS
    * Android
- Upgrade
    * pre<release-version>
- UI Responsive
    * Mobile View
    * Tablet View
- Pendo
    * Analytics Tracking Verification
```

## Injection Point

Phase 4b is responsible for appending these stub sections after grouping all Phase 4a
scenarios into canonical top-layer categories. If any standard checklist section is
already covered by evidence-derived scenarios under a matching subcategory, the
evidence-derived version takes precedence and no stub is appended.

## Validation

Phase 5b Checkpoint 17 verifies that all required standard checklist sections are
present. Missing sections for `user_facing` features are treated as release blockers.

<!-- #478-scope-disclaimer -->
## What this file is NOT

This checklist defines **which sections must appear**. It defines no thresholds — no
response-time budget, no latency figure, no timing target of any kind — and never has.

A drafted check must not cite this file as the source of a number. BCIN-8194 shipped checks
whose oracle read "...within the response-time budget documented in
`references/standard-qa-checklist.md`"; executors went looking for a budget that does not
exist here and fell back to a practical no-stall/no-blank-state judgment instead.

When a scenario genuinely needs a performance oracle, state the expectation in the scenario
itself with its own evidence, or write the qualitative bar plainly ("no stall, no blank
state") — do not attach a citation that does not back the claim.
