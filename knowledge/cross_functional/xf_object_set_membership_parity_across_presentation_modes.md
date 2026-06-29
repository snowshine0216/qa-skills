---
pattern_id: xf_object_set_membership_parity_across_presentation_modes
title: The set of objects shown must be identical across every presentation mode and consumer variant of the same source, not only their per-object actions
applies_when: feature adds a second presentation mode (tree vs list, grouped vs flat) of the same underlying object source OR introduces a per-consumer visibility flag/prop that filters which object categories are shown, such that the same folder/source can be rendered through more than one code path
skip_if: feature has exactly one presentation of the object source AND introduces no visibility flag/prop that varies which objects appear per consumer
scenario_template: "Open the same <object_source> (folder, hierarchy, or data-source root) in <presentation_mode_a> and in <presentation_mode_b>. Compare the full visible object set side by side, including <special_object_classes> (e.g. personal objects, MDX/data-source folders, shortcuts, disabled objects, browseable-but-non-list items). Repeat for every consumer of the source with the visibility flag set both ways. Expectation: every object visible in one presentation/consumer is visible in the other unless an explicit documented filter rule removes it; no object silently disappears because a filter or default-off prop is applied to only one render path."
placeholders: [object_source, presentation_mode_a, presentation_mode_b, special_object_classes]
acceptance_invariants: [The visible object set in the new presentation mode equals the visible set in the existing presentation mode for the same source path, Each special object class (personal objects, MDX/data-source folders, shortcuts) is present or absent identically across both presentations unless a documented rule says otherwise, A visibility flag/prop that defaults to a filtering value is verified set both ways at every consumer entry point, so no consumer silently empties a category, Any object-set difference between modes is traceable to an explicit documented filter rule, never to an unfiltered-vs-filtered code-path divergence]
target_category: Tree vs. List View Object Parity
applies_to_scenario_keywords: [tree, list, presentation, object set, parity, personal objects, mdx, data source, visible, filter]
applies_to_feature_keywords: [object browser, tree view, list view, report editor, data explorer, folder]
tier: core
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

When a feature renders the same object source through two presentation modes (tree and list) or through multiple consumers that each pass a visibility flag, the per-object *actions* are usually parity-tested but the *set of objects that appears* is not. A filter applied to only one render path — for example `sortAndFilterArray(treeNodes, isBrowsingObject)` narrowing the Personal Objects folder in the tree path only, or a `showMDXDataSources` prop that defaults to false and silently hides MDX folders for any consumer that does not set it — makes the two presentations disagree about which objects exist. The user sees one set in list view and a different set in tree view of the same folder.

## Why the QA plan typically misses it

The plan covers manipulation parity (double-click and right-click perform the same action in both modes) but treats the *membership* of the listing as a given. It never opens the same folder in both modes and diffs the object set, and it never enumerates the consumers that must pass a visibility flag identically. Default-off visibility props are especially dangerous because the gap is invisible on the happy path that sets the prop.

## How to apply

For every object source the feature can render, open it in each presentation mode and in each consumer and diff the full visible set, paying special attention to personal objects, MDX/data-source folders, shortcuts, and disabled objects. For every visibility flag/prop, test it both ways at every entry point and confirm no consumer silently empties a category.