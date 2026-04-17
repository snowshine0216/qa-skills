---
title: "Admin Modeling — Obtaining the Final Application URL"
type: operational
tags: [admin-modeling, application, library, url, navigation, browser-automation]
source: qa-browser-test/BCIN-2681
source_files:
  - output/qa-browser-test/BCIN-2681/lessons_learned.md
status: reviewed
created_at: 2026-04-16T17:35:00Z
updated_at: 2026-04-16T17:35:00Z
---

# Admin Modeling — Obtaining the Final Application URL

After **creating or editing** an application in the MicroStrategy Library admin console (`/MicroStrategyLibrary/apps/admin-modeling/#/application`), the URL bar still shows the **editor route**, NOT the actual rendered application. The current page address is the form, not the result.

## The Trap

The default browser URL (e.g. `https://<host>/MicroStrategyLibrary/apps/admin-modeling/#/application/<id>/edit` or similar) is the **editing surface**. Navigating to it does NOT render the published application — it reopens the editor for the same admin user. A test scenario that assumes "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.

## The Workaround

To actually view the published application as an end-user (or verify the System Status banner, locale, etc.):

1. After Save, return to the **Applications list** in admin-modeling.
2. **Hover** over the row of the application you just edited/created.
3. A copy-link affordance (icon or context menu) appears — **copy that link**.
4. **Open a NEW tab** (do NOT navigate the current tab — the admin-modeling SPA may swallow the navigation).
5. Paste the copied URL. The new tab loads the application via the regular `/MicroStrategyLibrary/app/...` route, where the banner, header, and rendered content can be observed.

## Why This Matters for Browser Automation

- **Do not** capture the URL from `window.location` after Save and expect it to be the test surface — it points at the editor.
- **Do not** click an inline "Open" or "Preview" button without checking the resulting URL — many of these stay inside the admin SPA.
- **Use a fresh tab** so the user-session cookie is exercised cleanly and any dismissal/locale state from the admin tab does not contaminate observation.
- **Record the copied URL** in test output so subsequent steps and resume runs can navigate directly without re-traversing admin-modeling.

## Pattern

```
1. Admin: edit/create application → Save
2. Admin: return to Applications list
3. Admin: hover row → copy link
4. Open new tab → paste → observe rendered application
5. Save the pasted URL to scenario notes for later steps
```

## Related

- [[session-timeout-handling]] — opening a new tab inherits session cookies; verify the tab is logged in
- [[report-editor-selectors]] — Library UI selector patterns once on the rendered surface

## Evidence

- BCIN-2681 scenario-01: editor URL after Save did NOT show the System Status banner; the published `/app` URL (obtained via hover-copy) was required.
