**Purpose:** User preferences on the Library surface — specifically the language preference quirk that does NOT apply to the active session without re-login.
**Related:** [../../interaction-skills/login.md](../../interaction-skills/login.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)
## The Library language preference is a SHARED per-user server setting; when multiple concurrent lanes all authenticate as the same aexpm user and each changes locale, the language a lane observes after re-login is whichever lane saved LAST, not the one this lane saved — a cross-lane race.

```text
playwright-cli --raw eval '() => ({htmlLang:document.documentElement.lang, title:document.title})'  // saved fr, re-login rendered ja
```

Evidence: Set aexpm language preference to French (France) 0000040C..., saved, signed out and back in; the re-loaded UI came up in JAPANESE (htmlLang='ja', title 'ライブラリ'), not French.
## In a non-English (Japanese) Library UI locale almost every navbar/sidebar affordance aria-label localizes (サイドバーを非表示, 通知, アカウント, グループを追加, 閉じる) BUT the project-selector control keeps a RAW ENGLISH aria-label 'Select project' (should be プロジェクトを選択). The folder context menu is fully localized including the folder-URL item ('リンクをコピー', class folder-context-menu-copy-url) and no confirmation toast renders in either locale, so the only raw-English leak on the folder-browsing chrome is this project-selector accessible label.

```text
document.querySelector('span[aria-label="Select project"]').getAttribute('aria-label') // => 'Select project' (raw English while the rest of the shell is Japanese); folder menu item .folder-context-menu-copy-url textContent === 'リンクをコピー'
```

Evidence: an earlier run scenario-42, Library 26.07 tec-l-1265449 as aexpm, UI locale = Japanese (option 000004114F95EF3956E52781700C1E7A) after sign-out/sign-in. Browse Folders (フォルダーを参照) open. Screenshots 003-japanese-home.png, 004-japanese-folder-context-menu.png, 005-japanese-folder-opened-content.png.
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

## Library 26.08 has NO per-request/URL locale override — `?locale=de`, `?lang=de`, `?language=de` and the mstrWeb-style `?Language=1031` are all silently ignored on `/MicroStrategyLibrary/app` (the app still loads `messages/en.js` with `html lang="en"`). The ONLY route to a non-English Library UI is the profile-level Preferences change plus a full logout/login, which mutates shared state for every other lane on the session. The cheap machine-readable oracle for "did the bundle actually flip" is the loaded locale bundle URL — do NOT gate on translated label text, since some strings (e.g. the subscription type name `Snapshot`) are identity strings in German and read exactly as they do in English.

```text
# Oracle: has the locale bundle actually flipped? (works for any target language)
playwright-cli --raw eval '() => ({
  lang: document.documentElement.lang,
  bundle: [...new Set(performance.getEntriesByType("resource").map(r=>r.name)
            .filter(n=>/DossierReact\/dist\/messages\//.test(n)))]
})'
# English session -> { lang:"en", bundle:[".../dist/messages/en.js?v=..."] }
# German  session -> { lang:"de", bundle:[".../dist/messages/de.js?v=..."] }
#
# A plain reload after Save does NOT flip it -- logout+login is mandatory:
#   click [data-feature-id="navbar-account"] -> [data-feature-id="account-logout"]
#   then #username / #password / #loginButton
# Restore value for a user that was never explicitly set is data-value "DEFAULT"
# (displayed "Default"), NOT "English (United States)" -- read the currently
# aria-selected option BEFORE switching so you can put the exact value back.
```

Evidence: BCIN-8194 Stage-5 LOC_German, Library 11.6.0800.01207 on tec-l-1183620
