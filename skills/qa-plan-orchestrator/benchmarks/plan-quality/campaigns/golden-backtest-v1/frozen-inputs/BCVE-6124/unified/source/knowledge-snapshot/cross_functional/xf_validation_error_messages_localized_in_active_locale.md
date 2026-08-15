---
pattern_id: xf_validation_error_messages_localized_in_active_locale
title: Client-side validation error messages must be localized in the active app locale, not only the default locale
applies_when: feature introduces client-side or server-side validation that surfaces a user-visible error string (field-level error, save-block message, inline warning) AND the application supports more than one locale via a user-selectable language setting
skip_if: feature has no validation surface that emits a user-visible error string OR the application is single-locale only
scenario_template: "Switch the application locale to a non-default supported locale (e.g., zh-CN, fr-FR, de-DE). Trigger <validation_rule> by submitting an invalid <input_field> value in the <feature_surface>. Expectation: the error message that appears is rendered in the active locale, the message id resolves to a translated string (no English fallback, no raw key, no untranslated stub), and any referenced field name or value placeholder is also localized."
placeholders: [validation_rule, input_field, feature_surface]
acceptance_invariants: [Every validation error surfaced by the feature has a translated string in every supported locale, No raw message key or English fallback leaks through when the active locale is non-default, The error rendering path reads from the same i18n bundle that the rest of the feature uses, Field names and value placeholders embedded in the error string are also localized]
target_category: i18n
applies_to_scenario_keywords: [validation, error message, save blocked, invalid, required, rejected]
applies_to_feature_keywords: [schedule, form, editor, admin, configuration, settings]
tier: core
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:28.402Z
---
## What this pattern is

Validation surfaces (end-before-start, missing required field, format violation) emit user-visible error strings. These strings live in i18n bundles, but a new validation rule is often added in code without a parallel addition in every locale's bundle. The default-locale path looks fine; non-default locales fall back to the message key, an English stub, or a blank string.

## Why the QA plan typically misses it

Validation scenarios are usually written and verified in the default locale only. The i18n section of the plan tends to cover display formatting (dates, numbers, timezones) but not validation error strings, because those strings are only visible after the tester deliberately triggers the negative path while also having switched locale.

## How to apply

For every validation rule the feature adds, run the negative-path scenario at least twice: once in the default locale, once in a non-default supported locale. Assert that the error string visible to the user is fully translated in the active locale — no raw keys, no English fallback, no untranslated placeholders.