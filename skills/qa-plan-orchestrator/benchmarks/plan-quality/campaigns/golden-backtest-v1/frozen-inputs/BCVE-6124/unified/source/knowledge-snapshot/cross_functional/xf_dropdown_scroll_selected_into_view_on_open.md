---
pattern_id: xf_dropdown_scroll_selected_into_view_on_open
title: Dropdowns and selectors must scroll the currently-selected item into view when opened, regardless of list length or selection position
applies_when: feature exposes a single-select dropdown, combobox, or selector backed by a list that can exceed the visible dropdown panel height AND the field can be pre-populated with a selection that lives outside the top of the list
skip_if: feature has no dropdown/selector OR the list always fits inside the panel without scrolling OR the dropdown has no concept of a current selection
scenario_template: "Pre-populate <selector> with a value whose entry sits outside the first visible page of the option list (e.g., near the middle or end of an alphabetized list). Open <selector>. Expectation: the dropdown panel renders with the currently-selected entry visible and highlighted, without the user having to scroll manually; keyboard navigation starts from the selected entry, not from the list head."
placeholders: [selector]
acceptance_invariants: [Opening a dropdown with a pre-selected value scrolls the selected entry into the visible panel, The selected entry is visually highlighted on open, Keyboard navigation (arrow keys, Page Up/Down) begins from the selected entry, not from the list head, Behavior holds for lists of any length and for selections anywhere in the list]
target_category: UI
applies_to_scenario_keywords: [dropdown, selector, combobox, select, scroll into view, preselected, open dropdown]
applies_to_feature_keywords: [timezone, language, locale, currency, country, category, picker]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:28.402Z
---
## What this pattern is

Dropdown components that back a long list (timezones, countries, currencies, categories) often default to scrolling the panel to the top on open, even when the field already has a selection that lives far down the list. The user opens the dropdown expecting to confirm or change their selection, sees the head of the list instead, and has to scroll to find their current value.

## Why the QA plan typically misses it

QA scripts that open a dropdown either start from an empty selection (so 'top of list' is correct) or use an example value that happens to sit near the top. The failure mode only reproduces for selections that are not visible at panel head — a permutation rarely enumerated.

## How to apply

For every dropdown the feature exposes that backs a list longer than the visible panel, add one scenario that pre-selects an entry far from the top, opens the dropdown, and asserts the selected entry is in the visible viewport and highlighted.