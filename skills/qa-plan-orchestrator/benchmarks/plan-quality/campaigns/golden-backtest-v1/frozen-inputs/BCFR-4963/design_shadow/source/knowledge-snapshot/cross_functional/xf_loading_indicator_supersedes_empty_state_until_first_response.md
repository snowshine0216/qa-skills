---
pattern_id: xf_loading_indicator_supersedes_empty_state_until_first_response
title: Initial fetch must show a loading indicator, never the empty state, until the first response settles
applies_when: feature adds a list-bearing surface (subscription blade, recents, search results, history) that has both a populated state and an empty state AND the data is fetched asynchronously after the surface is opened
skip_if: data is server-rendered before the surface paints OR the surface has no empty state (always shows static content)
scenario_template: "Open <list_surface> for the first time in a fresh session. Throttle the network so the initial fetch is observably slow. Observe the surface during the loading window. Expectation: a loading indicator is visible until the first response arrives. The empty-state message is NOT shown during loading, even momentarily."
placeholders: [list_surface]
acceptance_invariants: [No 'No results' / empty-state message appears during the initial fetch window, A loading affordance (spinner, skeleton, progress bar) is visible while the fetch is pending, When the fetch resolves with zero items, the empty state appears once, not flashed-then-replaced, When the fetch resolves with items, the loading indicator is replaced by the items, not by the empty state first]
target_category: Regression
applies_to_scenario_keywords: [open, load, empty, first run, fresh, blade, list, no results, subscription]
applies_to_feature_keywords: [subscription, blade, list, history, recents, search]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9606 — subscription blade showed the 'No Results' indicator during loading instead of the loading icon]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

A list surface with both a populated state and an empty state must show a third state — loading — while the initial fetch is in flight. Skipping the loading state and showing 'No results' immediately on render is a classic race: the surface mounts with `items === []` from default state, and the empty-state branch fires before the fetch resolves.

## Why the QA plan typically misses it

Plans test (1) a populated user and (2) a freshly-provisioned user — both assume the fetch has already resolved. The narrow defect window — initial fetch latency before the first response — is rarely exercised unless the network is throttled or the test fixture loads slowly.

## How to apply

For every list surface, add a scenario that opens the surface with an observably slow network. Assert the loading indicator wins over the empty state until the first response. Include one zero-result resolve and one populated resolve.