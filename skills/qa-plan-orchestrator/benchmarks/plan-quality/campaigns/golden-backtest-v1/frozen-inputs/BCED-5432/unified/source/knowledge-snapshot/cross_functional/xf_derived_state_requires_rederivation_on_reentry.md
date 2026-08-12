---
pattern_id: xf_derived_state_requires_rederivation_on_reentry
title: Derived identifiers (cache keys, shortcut IDs, ownership flags) must be re-derived on every entry path that uses them
applies_when: feature introduces backend or frontend state derived from an upstream identifier (subscription_id, shortcut_id, ownership flag) AND that derived state is consumed by multiple actions (cache lookup, save, convert, permission check) AND the upstream identifier is set or refreshed by only some of the entry paths
skip_if: derived state is read directly from a single source-of-truth on every consumer call (no caching, no Redux mirror) OR feature has a single entry path and a single consumer
scenario_template: "Trigger <consuming_action> on <object> after entering via <bypass_entry_path> (an entry path that does NOT pass through the code that populates <derived_identifier>). Expectation: the action either succeeds because <derived_identifier> was lazily re-derived, or fails cleanly with a clear message — never an undefined/null dereference or a silent stale-value reuse."
placeholders: [consuming_action, object, bypass_entry_path, derived_identifier]
acceptance_invariants: ["No console error of the form `Cannot read properties of undefined/null (reading '<key>')` on the consuming action after a bypass-entry path", Cache-keyed operations actually hit cache on a true repeat (verify with network inspection — repeated identical action under same derived identifier issues no duplicate backend request), When derived state is missing, the consumer either re-derives or surfaces a clean error — it does not proceed with a null/stale value, Every documented entry path to the consuming action is exercised once; one untested entry path is one silent misclassification waiting to ship]
target_category: Regression
applies_to_scenario_keywords: [convert, save, bookmark, cache, subscription, shortcut, ownership, re-open, navigate]
applies_to_feature_keywords: [personal view, bookmark, subscription, shortcut, cache, ownership]
tier: core
source_evidence: [BCDA-9155 / BCDA-9627 — post-Convert + shortcut close + reopen + page change hit `Cannot read properties of undefined (reading 'selKey')` because the converted-state Redux key was cleared but a re-entry path still read it, BCDA-9155 / BCFR-5166 — repeated open of the same Personal View bypasses cache entirely; subscriptionId not threaded into the cache key so re-derivation generates redundant iServer load, BCDA-9155 / BCFR-5170 — after ≥10 link traversals back to PV, save-as-bookmark errors because `pvShortcutId` was not refreshed by the link-back path, BCDA-9155 / BCDA-9869 — non-Library dashboard save-as-bookmark fails with 'Cannot find shortcut object from document instance' because `pvShortcutId` is derived only via the Library navigation route, "[object Object]"]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 2
created_at: 2026-05-23T01:20:42.000Z
---

## What this pattern is

Frontend and backend code routinely thread an identifier (subscription_id, shortcutId, ownership flag) from one navigation source and then assume every downstream consumer will see it. When the user reaches the same consumer via a different navigation path that does NOT pass through the populating code, the consumer reads `undefined`, `null`, or a stale prior value. Three failure modes follow:

1. Null dereference / console error (BCDA-9627, BCDA-9869).
2. Silent cache miss / redundant backend work (BCFR-5166).
3. Stale classification / wrong-branch behavior after many state mutations (BCFR-5170).

## Why the QA plan typically misses it

QA plans test the primary entry path (e.g., 'Open from subscription blade → Convert succeeds') and assume the same code runs for every entry. They rarely enumerate every entry path that reaches the same consumer. Caching is rarely positively tested — plans usually assert 'distinct inputs render distinctly' rather than 'identical inputs hit cache'.

## How to apply

For each consuming action (Convert, Save, Cache-hit, Permission check) enumerate every entry path that can lead to it. Scenario-test each path. For caching, write at least one positive scenario: repeat the same action with identical inputs and verify backend was called only once. For derived identifiers, exercise at least one entry path that intentionally bypasses the population code.