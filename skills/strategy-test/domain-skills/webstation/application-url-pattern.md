**Purpose:** After creating or editing an application in admin-modeling, the URL bar shows the EDITOR route — not the rendered app. This file gives the two ways to reach the rendered app and the trap that makes tests mis-verify.
**Related:** [./custom-application-banner.md](./custom-application-banner.md), [../library/system-status-banner.md](../library/system-status-banner.md), [../../interaction-skills/tabs.md](../../interaction-skills/tabs.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## The trap

The URL bar after Save shows the **editor**, not the running app:

```
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>/edit
```

Navigating back to that URL reopens the editor — not the published app. Tests that assume "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.

**Second trap:** the default Library home (`/MicroStrategyLibrary/app` with no application ID) renders the built-in "Strategy" app, not the custom application you just edited. Application-scoped settings (banners, locales) live on the CUSTOM app only.

## (a) Construct the URL directly (preferred)

Pattern:

```
<library-url>/app/config/<application-id>
```

Example:

```
https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/config/575DA7C1A1864C3F92A27F72B5D6142F
```

Deterministic, clipboard-free, and reproducible across sessions. The server redirects to `/auth/ui/loginPage?applicationId=<id>` if no session; returns to the app after login.

## (b) Hover-copy from the Applications list (fallback)

```
1. After Save, return to the Applications list in admin-modeling.
2. Hover the row of the application you just edited.
3. A copy-link affordance (icon or context menu) appears — copy that link.
4. Open a NEW tab (do NOT navigate the current tab — the admin-modeling SPA may swallow the navigation).
5. Paste the copied URL.
```

**Gotcha — copy affordance is automation-hostile.** Uses `document.execCommand('copy')` and the Clipboard API `readText()` is typically denied in automation contexts. If you need to intercept the copied URL programmatically, hook the `copy` event or read the link from the button's DOM attribute rather than `navigator.clipboard.readText()`.

## Where to get the application ID

- **From the admin-modeling editor URL** after Save — embedded in the hash (e.g. `#/application/<id>/edit`).
- **From `GET /api/v2/applications`** — returns each application's ID plus its systemStatus / locale / theme — see [../library/api-patterns.md](../library/api-patterns.md).
- **From the Applications list DOM** — the copy-link button usually exposes the ID as a `data-*` attribute or in its href.

## Rules for browser automation

- **Do not** capture the URL from `window.location` after Save and expect it to be the test surface — it points at the editor.
- **Do not** click an inline "Open" or "Preview" button without checking the resulting URL — many of these stay inside the admin SPA.
- **Do not** assume the default Library home shows the custom app's banner — it does not.
- **Use a fresh tab** so the user-session cookie is exercised cleanly and dismissal/locale state from the admin tab does not contaminate observation. See [../../interaction-skills/tabs.md](../../interaction-skills/tabs.md).
- **Record both the application ID AND the constructed URL** in test output so subsequent steps and resume runs can navigate directly without re-traversing admin-modeling.

## End-to-end pattern

```
1. Admin: create/edit application → Save → capture application ID
2. Construct URL: <library-url>/app/config/<id>
3. Open URL in new tab → log in if redirected to /auth/ui/loginPage
4. Observe rendered application (banner, locale, theme, etc.)
5. Persist <id> and URL to scenario notes for later steps / resume runs
```

Fallback to hover-copy only when the application ID is not obtainable from the admin flow or API.

## Evidence

BCIN-2681 sc-01 — editor URL after Save did NOT show the System Status banner; constructed URL `/app/config/575DA7C1A1864C3F92A27F72B5D6142F` resolved through `/auth/ui/loginPage?applicationId=...` → `/app/config/<id>?continue` and rendered the banner `Maintenance: 14:00–16:00 UTC` inside `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`.
