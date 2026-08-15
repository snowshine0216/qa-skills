---
pattern_id: xf_i18n_key_must_not_flash_raw_before_localization_resolves
title: i18n-bound titles / labels must never render the raw key — initial paint must wait for or default the localization
applies_when: feature introduces UI surfaces (window titles, menu labels, dialog headings) whose strings are looked up from an i18n bundle AND the bundle is loaded asynchronously or the lookup is performed before the bundle is ready
skip_if: all i18n strings are inlined at build time / no async bundle load OR the feature has no localized UI surfaces
scenario_template: "Open <localized_surface> and observe <visible_string_location> from the very first paint frame to the steady state. Expectation: at no point — including the first paint, animation frames, transition frames — does the raw i18n key (e.g. 'newReportWithApplication', 'newEmbeddingReportWithApplication') appear. The localized string is shown immediately, or a neutral fallback (empty / loading placeholder) is shown until the localized string resolves."
placeholders: [localized_surface, visible_string_location]
acceptance_invariants: [Raw i18n keys (camelCase / snake_case identifiers from the bundle) are never visible to the user, including during open-animation frames, If the bundle is async, a neutral placeholder (blank, spinner, or product brand) is shown instead of the raw key, Localized string remains stable after first paint — no flash-replace from key to translation, The same surface is tested in every supported locale, not only en-US, because raw-key flash is often invisible when the key looks like a plausible English string]
target_category: i18n
applies_to_scenario_keywords: [title, label, flash, raw key, i18n, localization, translate, window title, open animation]
applies_to_feature_keywords: [i18n, localization, window title, dialog, menu]
tier: core
source_evidence: [BCIN-7289 / BCIN-7806 — 'newEmbeddingReportWithApplication' raw key visible for a short time during the report-create open animation, BCIN-7289 / BCIN-7674 — window title displayed the raw key 'newReportWithApplication' when creating a blank report from the Workstation new report editor]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

A UI string lookup `t('newEmbeddingReportWithApplication')` returns the raw key when the i18n bundle is not yet hydrated. If the surface paints before the bundle resolves, the user briefly sees the bundle key as the visible label. The defect is timing-dependent and often invisible in en-US-only testing (the raw key might pass a casual glance).

## Why the QA plan typically misses it

QA plans validate that the *correct localized string* is shown in steady state and that *every locale* is covered. The narrow defect window — the milliseconds between surface paint and bundle resolve — is rarely scrutinized. Two distinct defect IDs in this feature (BCIN-7674 steady-state and BCIN-7806 open-animation flash) hit the same mechanism in different timing windows.

## How to apply

For every new i18n-bound surface, validate first-paint behavior — record the open animation and inspect frame-by-frame, or instrument the code to assert the bundle is ready before the surface mounts. The robust fix is to gate the surface render on bundle readiness or to use a neutral fallback string instead of the bundle key.