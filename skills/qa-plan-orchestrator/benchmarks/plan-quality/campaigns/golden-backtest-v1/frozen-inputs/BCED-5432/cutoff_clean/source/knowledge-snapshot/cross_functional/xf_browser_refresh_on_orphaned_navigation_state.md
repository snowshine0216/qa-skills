---
pattern_id: xf_browser_refresh_on_orphaned_navigation_state
title: Browser refresh on a navigation state that references a removed/missing sub-entity must show a clean error, not a stack trace
applies_when: feature URL or session state can encode a sub-entity reference (page id, panel id, viz id, prompt id) that may not exist in the underlying object's current definition AND the user can land on such a state through a feature transition (convert, navigate, link)
skip_if: feature URLs do not encode sub-entity references OR every URL transition explicitly validates sub-entity existence before commit
scenario_template: "Navigate to <sub_entity> within <object> via a path that does not validate <sub_entity> against the current <object> definition. Refresh the browser. Expectation: a clean error message names the missing <sub_entity>, OR the user is redirected to a valid default; no stack trace, no blank screen, no infinite spinner."
placeholders: [object, sub_entity]
acceptance_invariants: [Browser refresh on an orphaned sub-entity URL shows a clean user-facing error or redirects to a valid default, No JS stack trace or 'undefined' dereference appears in the console, The error message names the missing entity (page, panel, viz) so the user knows what was removed, The user can recover (navigate back to a valid page, close the surface) without a hard reload of the entire app]
target_category: Error
applies_to_scenario_keywords: [refresh, reload, page deleted, url, orphan, missing page, TOC]
applies_to_feature_keywords: [personal view, bookmark, shortcut, dossier, dashboard, page]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9716 — opening a Personal View, navigating to a page not in the shortcut TOC, then refreshing the browser produced a 'page deleted' error, BCDA-9155 / BCDA-9621 — refresh after Convert to Bookmark when the TOC differed from the shortcut produced a 'page is deleted' error]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

Feature URLs often encode sub-entity references (e.g., `?pageId=42&panelId=7`). After a transition (convert, navigate, page-delete, TOC change), the sub-entity reference can become stale. A browser refresh replays the URL against the new state and surfaces the mismatch. Without explicit handling, the user sees a stack trace, a blank screen, or a misleading 'page deleted' error.

## Why the QA plan typically misses it

Refresh scenarios are usually tested with a stable URL. The combination 'transition that changes valid sub-entities' + 'URL still references old sub-entities' + 'browser refresh' is rarely enumerated.

## How to apply

For every transition that can change the set of valid sub-entities, add one scenario: perform the transition → navigate to a URL that references a now-removed sub-entity → refresh. Assert a clean error or clean redirect, never a stack trace.