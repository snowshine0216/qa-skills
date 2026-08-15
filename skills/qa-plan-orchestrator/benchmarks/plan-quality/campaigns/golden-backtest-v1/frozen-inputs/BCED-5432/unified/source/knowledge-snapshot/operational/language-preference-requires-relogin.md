---
title: "Language Preference — Requires Re-Login to Take Effect"
type: operational
tags: [preference, locale, language, authentication, re-login, browser-automation]
source: qa-browser-test
source_files: []
status: reviewed
created_at: 2026-04-18T00:00:00Z
updated_at: 2026-04-18T00:00:00Z
---

# Language Preference — Requires Re-Login to Take Effect

Changing the user's language preference in MicroStrategy Library does **not** apply to the active session. The server persists the new preference immediately on save, but the UI continues rendering in the previously-loaded language bundle until the user signs out and signs back in.

## Where to toggle

MicroStrategy Library → user menu → **Preferences** → **Language** → select language → **Save**.

## Expected behavior (after save)

- API reflects the new preference on subsequent auth calls.
- The current browser session keeps the old language bundle. Menus, buttons, labels, and error messages all continue to render in the previous language.

## Required action for the preference to take effect

1. Save the language change.
2. Sign out of MicroStrategy Library.
3. Sign back in with the same user.
4. Verify the UI is now in the new language.

## Testing guidance (for automated scenarios)

- Do **not** assert new-language UI text immediately after saving — the save succeeds but the labels stay in the old language.
- Explicitly script sign-out + sign-in after the preference change; then resume verification.
- When the scenario only needs to confirm the preference was saved, inspect the user-profile API response instead of the UI.

## Source

Observed during qa-browser-test runs against Admin Modeling application scenarios. Confirmed across Library 2021+ builds.
