**Purpose:** Map of the Webstation surface (Workstation SPA at `/MicroStrategyLibrary/apps/workstation`) — iframe structure, entry page, credential slot, and cross-links to editor-UI topics.
**Related:** [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md), [../library/README.md](../library/README.md), [./application-editor.md](./application-editor.md), [./application-url-pattern.md](./application-url-pattern.md), [./attribute-editor.md](./attribute-editor.md), [./custom-application-banner.md](./custom-application-banner.md), [./environment-settings.md](./environment-settings.md), [./filter-editor.md](./filter-editor.md), [./metric-editor.md](./metric-editor.md), [./project-settings.md](./project-settings.md), [./schema-lock.md](./schema-lock.md), [./subscription-monitor.md](./subscription-monitor.md), [./user-authoring.md](./user-authoring.md)

> **App slug renamed: `admin-modeling` → `workstation`.** Current builds (verified 26.x on tec-l-1183620, Jun 2026) serve the SPA at `/MicroStrategyLibrary/apps/workstation`. The old `/apps/admin-modeling` path returns **HTTP 404 once authenticated** (an unauthenticated `curl` still 303-redirects to login first — that 303 is NOT proof the app exists; confirm with an authenticated request or the in-pod `apps/` listing). Hash routes (`#/objects`, `#/schemas`, `#/create-user`, editor `windowId`/`ctx` shapes) are unchanged. Older lab builds may still use `admin-modeling`.
## On Strategy ONE July 2026 (tec-l-1265449) the Workstation SPA is served ONLY at /MicroStrategyLibrary/apps/workstation/ WITH a trailing slash. Both /apps/workstation (no slash) and the legacy /apps/admin-modeling return an authenticated HTTP 404 page, which reads as 'Workstation web is not deployed' and can send a unit down a dead-end BI-Web fallback. The reliable discovery route is the Library sidebar entry [data-feature-id="library-sidebar-admin-link"] (labelled 'Workstation'), which opens the app IN A NEW TAB - so after clicking it you must playwright-cli tab-list / tab-select the new tab; the original tab keeps rendering /MicroStrategyLibrary/app and looks like the click did nothing.

```text
# 404 on this build:
#   https://<host>/MicroStrategyLibrary/apps/workstation
#   https://<host>/MicroStrategyLibrary/apps/admin-modeling
# WORKS (trailing slash):
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/users"
# Or discover it from Library (opens a NEW tab):
playwright-cli click '[data-feature-id="library-sidebar-admin-link"]'
playwright-cli tab-list && playwright-cli tab-select 1
```

Evidence: an earlier run Stage 5 unit USR_Sharer: goto /apps/workstation and /apps/admin-modeling both returned document.title 'HTTP Status 404 - Not Found'; the Library sidebar link opened tab 1 at /apps/workstation/#/user-connections and that URL shape then worked for every later navigation.
## URL shape

```
# Workstation SPA root (Applications list)
https://<host>/MicroStrategyLibrary/apps/workstation

# Editor for a specific application (hash route inside the SPA)
https://<host>/MicroStrategyLibrary/apps/workstation#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...

# Objects browser (metrics, attributes, facts, …)
https://<host>/MicroStrategyLibrary/apps/workstation/#/objects

# New-metric editor (ctx = base64 of {"objectType":"Metric","projectId":"<id>","breadcrumbs":[…]})
https://<host>/MicroStrategyLibrary/apps/workstation/#/objects/new-metric?windowId=metricEditorNew&ctx=<base64-json>
```

**Gotcha:** Direct navigation to `#/application/<id>/edit` does NOT render the editor — the hash route must match the full `windowId=...&editorCtx=...` shape. Prefer entering via **right-click an app row → Edit** from the Applications list, or **New Application**. The `new-metric` editor route above DOES mount on direct navigation (it carries its own `windowId=metricEditorNew&ctx=`).

## Iframe boundary

The workstation SPA runs inside its own iframe. Locale formatting, time-picker state, and modal parents all respect this boundary:

- The **User Comments save modal** is rendered in the PARENT document, not inside the iframe. Query it via `document.querySelectorAll` — see [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md).
- Locale display inside the editor does NOT inherit from the Library shell — see [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md).

## Credential slot

```
QA_WEBSTATION_<SLOT>_URL    # usually /MicroStrategyLibrary/apps/workstation
QA_WEBSTATION_<SLOT>_USER
QA_WEBSTATION_<SLOT>_PASS
```

In most labs, Library and Webstation share the same admin user — caller can reuse the same slot or define both explicitly. See [../../interaction-skills/login.md](../../interaction-skills/login.md).

## Topic files

- [metric-editor.md](./metric-editor.md) — create / edit metrics: `metricEditorNew` iframe, Formula→Validate→OK gate that unlocks the Breakdown/Formatting/**Options** tabs, the "Allow smart metric" toggle (and what it does NOT validate), insert-fact-to-disambiguate, Save As → folder picker. Source: BCSM-6924.
- [custom-application-banner.md](./custom-application-banner.md) — editor UI for the System Status banner: STATUS MESSAGE section on General tab, TZ dropdown, schedule time inputs, required-field UI gaps. Source: BCIN-2681.
- [application-url-pattern.md](./application-url-pattern.md) — constructing `/app/config/<id>` after Save; where to find the application ID; why editor URLs don't render the published app. Source: workstation-application-url.
- [user-authoring.md](./user-authoring.md) — create/edit MicroStrategy users: iframe access, React input filling, required-field order, User Groups ag-grid, Save → User Comments modal. Source: BCFR-3695.
- [attribute-editor.md](./attribute-editor.md) — duplicate / rename / set Element display (Unlocked, Locked, Limit) for attributes; iframe map (`objectsBlade` + `attributeEditor`); full save → User Comments flow; the only browser surface that can change Element display (BI Web cannot). Source: BCIN-7624.
- [schema-lock.md](./schema-lock.md) — diagnose `Schema ... cannot be modified` 500s and the in-editor lock banner; release via Schemas page Unlock (NOT the in-editor `Enable Editing` button — that returns 400). Source: BCIN-7624.

## The Workstation SPA is only served from `/MicroStrategyLibrary/apps/workstation/` **with a trailing slash**. The slash-less form documented as "SPA root" in `domain-skills/webstation/README.md` returns a Tomcat `HTTP Status 404 - Not Found` page *while authenticated* — so a 404 on `/apps/<slug>` is NOT proof the slug is wrong or the app is missing; re-probe with the trailing slash before concluding anything. `/apps/workstation/index.html` also 404s (only the directory form works). On this build `/apps/admin-modeling` and `/apps/admin-modeling/` both 404, confirming the slug rename. With the trailing slash present, hash routes DO mount on direct navigation (e.g. `/apps/workstation/#/subscriptions` lands on My Subscriptions), and the Library session cookie carries over with no re-login.

```text
# 404 while authenticated (misleading — looks like a missing app):
playwright-cli goto "$HOST/MicroStrategyLibrary/apps/workstation"    # title: HTTP Status 404 - Not Found
# WORKS — trailing slash:
playwright-cli goto "$HOST/MicroStrategyLibrary/apps/workstation/"   # title: Workstation
playwright-cli goto "$HOST/MicroStrategyLibrary/apps/workstation/#/subscriptions"  # title: My Subscriptions
playwright-cli --raw eval '() => ({ user: document.querySelector(".nav-bar__user-name").textContent })'
```

Evidence: BCIN-8194 Stage-5 object CLI_Workstation on tec-l-1183620 (26.x)
