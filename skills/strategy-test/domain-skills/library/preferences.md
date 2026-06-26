**Purpose:** User preferences on the Library surface — specifically the language preference quirk that does NOT apply to the active session without re-login.
**Related:** [../../interaction-skills/login.md](../../interaction-skills/login.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)

## Language preference — requires re-login

Changing the user's language preference in MicroStrategy Library does **NOT** apply to the active session. The server persists the new preference immediately on save, but the UI continues rendering in the previously-loaded language bundle until the user signs out and signs back in.

## Where to toggle

MicroStrategy Library → user menu → **Preferences** → **Language** → select language → **Save**.

## Expected behavior (after Save)

- API reflects the new preference on subsequent auth calls.
- The current browser session keeps the old language bundle. Menus, buttons, labels, and error messages continue to render in the previous language.

## Required action for the preference to take effect

```
1. Save the language change.
2. Sign out of MicroStrategy Library.
3. Sign back in with the same user.
4. Verify the UI is now in the new language.
```

See [../../interaction-skills/login.md](../../interaction-skills/login.md) for the login flow.

## Selecting the language in the GUI (DOM)

The Language control is a custom combobox (`[data-feature-id="account-preferences-language-select"]`); its options are `[data-feature-id="account-preferences-language-option"]` whose **`data-value` is the language object's REST id**; Save is `[data-feature-id="account-preferences-save"]`.

- **A synthetic click does not select an option** — you must dispatch a mouse-event sequence on it. Recipe: [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md) § account-preferences combobox.
- **Verify the selection by the option's `aria-selected="true"` (matched on `data-value`), NOT the displayed name** — the label localizes for non-English languages (e.g. `Chinese (Simplified)` renders as `中文(简体)`), so a text comparison false-fails. This DOM check only confirms the preference was selected + saved; the rendered UI bundle still needs the re-login above.

## Testing guidance

- **Do not** assert new-language UI text immediately after saving — the save succeeds but the labels stay in the old language.
- **Explicitly script** sign-out + sign-in after the preference change; then resume verification.
- When the scenario only needs to confirm the preference was saved, **inspect the user-profile API response** instead of the UI.

## Evidence

Observed during qa-browser-test runs against Admin Modeling application scenarios. Confirmed across Library 2021+ builds.
