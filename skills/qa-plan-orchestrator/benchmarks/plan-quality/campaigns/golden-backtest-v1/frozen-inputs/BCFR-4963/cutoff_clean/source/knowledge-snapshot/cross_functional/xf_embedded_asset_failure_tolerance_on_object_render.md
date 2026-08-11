---
pattern_id: xf_embedded_asset_failure_tolerance_on_object_render
title: Embedded asset (image, font, icon) load failure must not surface as a misleading 'object not found' error on the host render
applies_when: feature renders an object that can embed external assets (images, fonts, icons, attachments) AND asset load failures are surfaced through the same error channel as object-not-found errors
skip_if: objects cannot embed external assets OR asset loads are isolated from the host-render error channel
scenario_template: "Render <host_object> that embeds <asset_type>. Cause <asset_type> to fail to load (broken reference, network drop on the asset URL, deleted asset). Expectation: the host object renders with a clear per-asset failure indicator (broken-image icon, asset-name placeholder, inline error); the host object does NOT show a top-level 'object not found' or 'cannot be accessed' error that misattributes the failure to the host."
placeholders: [host_object, asset_type]
acceptance_invariants: [Embedded asset failure produces a per-asset failure indicator scoped to that asset, not a top-level host error, The host object's other content still renders; only the failed asset's slot shows the failure, Error messages identify the asset (not the host) as the missing item, User can continue to interact with the host object's working content]
target_category: Error
applies_to_scenario_keywords: [image, asset, embedded, broken, not found, cannot find, load failure]
applies_to_feature_keywords: [personal view, dashboard, dossier, image, embedded]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9723 — opening a Personal View containing an inserted image surfaced 'The item you are trying to access cannot be found. It may have been deleted.' — a host-level error that misattributed an asset-load failure to the host Personal View]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

Objects (dashboards, documents, pages) embed external assets — images, fonts, icons, attachments. When an asset fails to load, the failure must be surfaced as a per-asset failure indicator, not as a host-level 'object not found' error. Misattributed errors send users on wild-goose-chases looking for the host when the actual problem is one broken image.

## Why the QA plan typically misses it

Plans test the host render with intact assets. Asset-load failure is rarely scenario-tested because it requires deliberate asset corruption.

## How to apply

For every host object type that can embed assets, add one scenario: render the host with a deliberately broken asset reference. Assert per-asset failure indicator and continued host functionality. The host-level error pathway is reserved for actual host-level failures.