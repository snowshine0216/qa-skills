---
pattern_id: xf_post_conversion_restore_baseline_covers_all_manipulation_types
title: Post-conversion Reset baseline must include every captured manipulation type, not just structural/data manipulations
applies_when: feature converts an in-memory captured state (Personal View, draft, snapshot) into a persistent restore baseline (bookmark, saved view) AND the captured state can include multiple manipulation types AND a Reset / Restore action is offered against that baseline
skip_if: Reset / Restore is not exposed against the converted baseline OR the captured state only supports a single manipulation type
scenario_template: "Capture <captured_object> with a <manipulation_type> manipulation. Convert <captured_object> to <persistent_baseline>. After conversion, perform a new in-memory change and click Reset. Expectation: Reset restores the captured <manipulation_type> exactly as it was at the moment of conversion, not a default value and not the pre-capture state."
placeholders: [captured_object, persistent_baseline, manipulation_type]
acceptance_invariants: [Reset restores the converted baseline's captured state across every supported manipulation type (data, layout, formatting, color palette, sort, filter, prompt, page), No manipulation type is silently absent from the restore — Reset returns to the moment-of-conversion state, not a fallback default, The restore matches across surfaces (Library and BI Web see the same restored state), Formatting and visual-style manipulations (color palette, font, conditional formatting) are explicitly enumerated in the restore-coverage matrix, not assumed to be covered by structural manipulation tests]
target_category: Regression
applies_to_scenario_keywords: [reset, restore, convert, bookmark, baseline, color palette, formatting, manipulation]
applies_to_feature_keywords: [personal view, bookmark, convert, color palette, formatting]
tier: core
source_evidence: [BCDA-9155 / BCFR-5002 — after Convert to Bookmark with a changed color palette, Reset did not restore the color palette; structural manipulations were restored correctly but the formatting/color-palette manipulation was silently absent from the converted baseline's restore set]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

A conversion (Personal View → Bookmark, draft → published, snapshot → saved view) builds a 'restore baseline'. The baseline must capture every manipulation type the source supported — not just the structural manipulations the implementation team had in mind. Formatting manipulations (color palette, conditional formatting, font, axis style) are the most frequent omissions because they live in a different state slice than structural manipulations.

## Why the QA plan typically misses it

The plan's Reset/Restore scenarios usually pick one or two manipulation types and assume the rest follow. The implementation pipes structural manipulations into the baseline through one code path and formatting through another; the formatting path is the one that regresses.

## How to apply

Enumerate every supported manipulation type. For each, add one scenario: capture with that manipulation → convert → make a different change → Reset. Verify the captured value of that manipulation type is restored. Formatting and color-palette manipulations deserve dedicated scenarios.