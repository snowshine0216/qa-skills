---
pattern_id: xf_mode_flag_leaks_across_navigation_entry_points
title: Feature-mode flag must clear on every cross-context re-entry, not just on explicit exit
applies_when: feature introduces a UI mode that branches rendering or affordances on a per-session flag (e.g. PV mode, edit mode, selection mode) AND the same underlying object is reachable from multiple navigation entry points (shortcut, recents, search, deep link, in-app link, back button)
skip_if: feature has exactly one navigation entry point to the underlying object OR the mode flag is part of the URL and rehydrated from the URL on every navigation
scenario_template: "Enter <feature_mode> on <object> via <primary_entry_point>. Without explicitly exiting the mode, navigate to the same <object> via <alternate_entry_point>. Inspect mode-bearing affordances. Expectation: <object> renders in its default (non-feature-mode) state — the mode flag does not leak across the alternate entry path."
placeholders: [feature_mode, object, primary_entry_point, alternate_entry_point]
acceptance_invariants: [Mode-bearing affordances (convert, mode-only toolbar entries, mode badges) are absent on the alternate-entry re-render, Re-rendered object does not show any captured mode-state (manipulations, selections, in-memory deltas), Returning to the primary entry point still shows mode if the mode was not explicitly exited (mode persistence is not erased — it is only scoped), Browser back/forward between the two entry points does not produce mixed renders where some affordances reflect mode and others do not]
target_category: Regression
applies_to_scenario_keywords: [open, navigate, shortcut, recents, search, deep link, back, link, entry point, mode]
applies_to_feature_keywords: [personal view, edit mode, selection mode, preview mode, shortcut, subscription]
tier: core
source_evidence: [BCDA-9155 / BCDA-9601 — opening a dashboard from recent search after a PV open caused the dashboard to render as a Personal View, BCDA-9155 / BCDA-9644 — opening the shortcut from Recents blade after PV open showed PV mode and Convert button, BCDA-9155 / BCDA-9585 — opening the shortcut directly after PV open inherited PV mode, BCDA-9155 / BCDA-9658 — Reset from the shortcut's info window after PV open re-entered PV mode, BCDA-9155 / BCDA-9610 — link (same-tab) and back caused the dashboard to remain in shortcut/PV view, BCDA-9155 / BCDA-9627 — post-convert re-entry via shortcut + page change hit `Cannot read properties of undefined (reading 'selKey')` because mode-residual state was read after teardown]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

A feature mode (Personal View mode, edit mode, selection mode, etc.) is normally entered through one navigation path (e.g., 'Open Personal View' from a subscription blade). The implementation flags the dossier as 'in mode' via a Redux/session bit. The same underlying object remains reachable from many other navigation entry points (shortcut blade, Recents, search results, deep links, viz drill-throughs, browser back). Each alternate entry must reset the mode flag for that view's render — otherwise the mode silently contaminates an unrelated navigation context.

## Why the QA plan typically misses it

QA plans tend to cover the primary mode-entry happy path and one isolation check ("user's saved shortcut state is not overwritten by PV open"). The cross-functional risk is the matrix of alternate entry points multiplied by the post-mode-entry state. Each alternate entry is a fresh re-derivation opportunity that the plan rarely enumerates.

## How to apply

Enumerate every navigation entry point that reaches the same object class. For each, scenario-test: open in mode via primary entry, then re-open via the alternate entry without explicit exit. The alternate entry's render must be the default (non-mode) render. Same-tab link + back is a special case because the browser back transition often reuses an in-memory snapshot rather than re-deriving.