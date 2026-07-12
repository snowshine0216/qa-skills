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
