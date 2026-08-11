---
pattern_id: xf_status_indicator_visual_coverage_across_all_states
title: Status indicators and badges must be visually verified across every state value the feature can produce, not just the active or default state
applies_when: feature renders a status indicator (badge, pill, icon, colored chip, label) whose appearance is driven by a state enum or by a derived condition with more than two possible values (e.g., enabled / disabled / pending / scheduled / expired)
skip_if: feature has no status indicator UI OR the indicator has only one rendered form (boolean visible/hidden with no state-dependent styling)
scenario_template: "Configure the feature into each of <state_values> in turn. For each state, open the <surface_where_indicator_appears> and visually inspect the <status_indicator>. Expectation: the indicator renders correctly in every state — correct label, correct color/severity styling, correct icon, correct alignment, no overlap with neighboring UI, no truncation, no fallback to a missing-state stub."
placeholders: [state_values, surface_where_indicator_appears, status_indicator]
acceptance_invariants: [Every state value the feature can produce has been visually inspected at least once, Each state's indicator has correct label text, color/severity styling, and (if applicable) icon, No state renders as a missing-data placeholder, a blank chip, or an untranslated key, Indicator alignment, padding, and truncation behavior are consistent across all states]
target_category: UI
applies_to_scenario_keywords: [status badge, indicator, chip, pill, state display, schedule status, visual state]
applies_to_feature_keywords: [schedule, status, editor, list view, admin]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:28.402Z
---
## What this pattern is

Features often introduce a status indicator whose styling is driven by an enum (enabled, disabled, pending, scheduled, expired). Test scripts commonly verify only the most-used states (typically 'enabled' and 'disabled') and leave the others uncovered. Visual defects — wrong color, missing icon, untranslated label, alignment glitch — sit in the rarely-rendered states.

## Why the QA plan typically misses it

The plan tends to cover the indicator implicitly inside functional scenarios (configure a schedule, see the banner appear). The indicator's pure visual contract across every enum value is rarely a standalone scenario.

## How to apply

For every status indicator the feature introduces, enumerate every state value the feature can produce, and add one visual-inspection scenario per state. Assert correct label, styling, icon, and alignment in each.