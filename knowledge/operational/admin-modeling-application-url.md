---
title: "Admin Modeling — Obtaining the Final Application URL"
type: operational
tags: [admin-modeling, application, library, url, navigation, browser-automation]
source: qa-browser-test/BCIN-2681
source_files:
  - output/qa-browser-test/BCIN-2681/lessons_learned.md
status: reviewed
created_at: 2026-04-16T17:35:00Z
updated_at: 2026-04-17T16:30:00Z
---

# Admin Modeling — Obtaining the Final Application URL

After **creating or editing** an application in the MicroStrategy Library admin console (`/MicroStrategyLibrary/apps/admin-modeling/#/application`), the URL bar still shows the **editor route**, NOT the actual rendered application. The current page address is the form, not the result.

## The Trap

The default browser URL (e.g. `https://<host>/MicroStrategyLibrary/apps/admin-modeling/#/application/<id>/edit` or similar) is the **editing surface**. Navigating to it does NOT render the published application — it reopens the editor for the same admin user. A test scenario that assumes "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.

A second trap: the **default Library home** (`/MicroStrategyLibrary/app` with no application ID) renders the built-in "Strategy" app, not the custom application you just edited. System Status banners, locales, and other application-scoped settings live on the custom app only — navigating to the default Library home will always show the *wrong* banner (or none).

## Two Ways to Reach the Rendered Application

### (a) Hover-copy from the Applications list

1. After Save, return to the **Applications list** in admin-modeling.
2. **Hover** over the row of the application you just edited/created.
3. A copy-link affordance (icon or context menu) appears — **copy that link**.
4. **Open a NEW tab** (do NOT navigate the current tab — the admin-modeling SPA may swallow the navigation).
5. Paste the copied URL. The new tab loads the application via the regular `/MicroStrategyLibrary/app/config/<id>` route.

Caveat: the copy affordance uses `document.execCommand('copy')` and the Clipboard API `readText()` is typically denied in automation contexts. If you need to intercept the copied URL programmatically, hook the `copy` event or read the link from the button's DOM attribute rather than `navigator.clipboard.readText()`.

### (b) Construct the URL directly (preferred when application ID is known)

Pattern:

```
<library-url>/app/config/<application-id>
```

Example:

```
https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/config/575DA7C1A1864C3F92A27F72B5D6142F
```

This is **deterministic, clipboard-free, and reproducible across sessions**. Prefer this whenever the application ID is available — it avoids the hover + copy + paste dance entirely. The server will redirect to `/auth/ui/loginPage?applicationId=<id>` if a session is not yet established, then return to the configured app surface after login.

## Where to Get the Application ID

- **From the admin-modeling editor URL** after Save — the ID is usually embedded in the hash route (e.g. `#/application/<id>/edit`).
- **From the `/api/v2/applications` listing** — returns each application's ID along with its systemStatus / locale / theme configuration.
- **From the Applications list DOM** — the copy-link button typically exposes the ID as a `data-*` attribute or within its href.

## Why This Matters for Browser Automation

- **Do not** capture the URL from `window.location` after Save and expect it to be the test surface — it points at the editor.
- **Do not** click an inline "Open" or "Preview" button without checking the resulting URL — many of these stay inside the admin SPA.
- **Do not** assume the default Library home shows the custom app's banner — it does not. Application-scoped UI (banners, locales) is only visible on `/app/config/<id>`.
- **Use a fresh tab** so the user-session cookie is exercised cleanly and any dismissal/locale state from the admin tab does not contaminate observation.
- **Record both the application ID AND the constructed URL** in test output so subsequent steps and resume runs can navigate directly without re-traversing admin-modeling.

## Pattern

```
1. Admin: create/edit application → Save → capture application ID
2. Construct URL: <library-url>/app/config/<id>
3. Open URL in new tab → log in if redirected to /auth/ui/loginPage
4. Observe rendered application (banner, locale, theme, etc.)
5. Persist <id> and URL to scenario notes for later steps / resume runs
```

Fallback to hover-copy only when the application ID is not obtainable from the admin flow or API.

## Related

- [[session-timeout-handling]] — opening a new tab inherits session cookies; verify the tab is logged in
- [[report-editor-selectors]] — Library UI selector patterns once on the rendered surface

## Evidence

- BCIN-2681 scenario-01 (first attempt): editor URL after Save did NOT show the System Status banner; navigating to the default Library home also did not (banners are application-scoped).
- BCIN-2681 scenario-01 (retry): constructed URL `/app/config/575DA7C1A1864C3F92A27F72B5D6142F` resolved through `/auth/ui/loginPage?applicationId=...` → `/app/config/<id>?continue` and rendered the banner `Maintenance: 14:00–16:00 UTC` inside `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content` — verifying the constructed-URL path end-to-end.
