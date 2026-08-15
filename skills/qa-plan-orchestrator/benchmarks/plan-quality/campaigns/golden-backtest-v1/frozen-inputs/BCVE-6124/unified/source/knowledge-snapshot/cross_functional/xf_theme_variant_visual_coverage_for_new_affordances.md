---
pattern_id: xf_theme_variant_visual_coverage_for_new_affordances
title: Every new affordance must be visually verified in both light and dark theme
applies_when: feature adds new buttons, badges, icons, loading indicators, or other visual affordances AND the product supports a dark-mode (or alternate theme) variant
skip_if: product does not support theming OR the new affordance is render-text-only with no custom styling
scenario_template: "Render <new_affordance> on its host surface. Switch the application theme to <alternate_theme>. Expectation: <new_affordance> renders with correct color, contrast, and visibility under <alternate_theme>; the affordance is visible against the background and matches the existing affordance styling under that theme."
placeholders: [new_affordance, alternate_theme]
acceptance_invariants: [Each new visual affordance is verified in every supported theme (light, dark, high-contrast where applicable), Color, contrast, and visibility match the existing affordance styling under the alternate theme, Loading indicators and disabled-state styling are visible under the alternate theme (not invisible against the background), No affordance is missing from the plan's theme-coverage matrix]
target_category: Compatibility
applies_to_scenario_keywords: [dark mode, theme, color, contrast, visible, button, icon, loading]
applies_to_feature_keywords: [personal view, bookmark, convert, dark mode, subscription]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9587 — Open Personal View button rendered with wrong color in dark mode, BCDA-9155 / BCDA-9653 — Convert to Bookmark loading indicator was not visible in dark mode]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

Features add buttons, icons, badges, and loading indicators that are styled via the active theme. Each new visual affordance must be verified in every supported theme, not just the default. Loading indicators and disabled states are the most frequent regressions because they often use a sibling color token that doesn't have a defined dark-mode value.

## Why the QA plan typically misses it

The plan implicitly assumes light theme. Dark mode is treated as a generic compatibility line item rather than a per-affordance matrix.

## How to apply

Maintain a per-affordance theme matrix in the plan: every new button/badge/icon/loading-indicator × every supported theme = one verification cell. Loading and disabled states deserve dedicated cells because they regress most often.