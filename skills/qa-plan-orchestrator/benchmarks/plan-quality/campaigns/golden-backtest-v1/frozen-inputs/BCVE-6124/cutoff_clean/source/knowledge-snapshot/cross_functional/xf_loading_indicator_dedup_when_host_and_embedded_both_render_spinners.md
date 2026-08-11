---
pattern_id: xf_loading_indicator_dedup_when_host_and_embedded_both_render_spinners
title: Embedded-in-host surfaces must show exactly one loading indicator — host and embedded must not both render spinners simultaneously
applies_when: feature embeds a component / iframe / micro-frontend authored by one team inside a shell authored by another team AND both layers independently track and render a loading indicator for the same operation
skip_if: feature has a single rendering layer (no host + embedded composition) OR the host suppresses its loading indicator while embedded content is present
scenario_template: "Open <embedded_surface> inside <host_shell> and observe the loading phase (create / edit / refresh). Expectation: exactly one loading indicator is visible at any time; the host indicator and the embedded indicator do not both render simultaneously. Loading indicators do not stack, overlap, or replace each other during the same load."
placeholders: [embedded_surface, host_shell]
acceptance_invariants: [Exactly one loading affordance is visible during the entire load phase, No double-spinner / two-icons state is observable, Resize / re-mount cycles do not re-introduce a second spinner, If the embedded surface owns the loading indicator, the host's default spinner is suppressed during embedded mounts (and vice versa)]
target_category: Regression
applies_to_scenario_keywords: [loading, spinner, two icons, double, embedded, iframe, host, create, edit]
applies_to_feature_keywords: [embedding, embedded, iframe, workstation, host, shell]
tier: edge
source_evidence: [BCIN-7289 / BCIN-7668 — two loading icons appeared when creating / editing a report because both the Workstation host shell and the embedded Library editor independently rendered a loading spinner]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

When a feature embeds one team's component inside another team's host (Library editor inside Workstation, micro-frontend inside a shell, iframe inside a parent app), each layer typically owns its own loading-state machine. Without explicit coordination, both layers render a spinner during the initial mount, and the user sees two stacked / adjacent loading indicators. The fix requires either suppressing the host's default spinner while embedded content is present, or having the embedded content signal the host to stop spinning once embedded loading has begun.

## Why the QA plan typically misses it

QA plans treat the embedded and the host as separate test surfaces, each with their own loading scenario. The composition — open the embedded surface inside the host and inspect for spinner dedup — is rarely an explicit scenario unless the defect has already been seen.

## How to apply

For every embedded-in-host surface in the feature, add an explicit 'single loading indicator' assertion across the entire load lifecycle (initial mount, re-mount on navigation, refresh, error retry). Cover both fast and slow networks — the double-spinner defect often only appears when the load is slow enough to observe.