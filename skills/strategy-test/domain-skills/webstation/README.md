**Purpose:** Map of the Webstation surface (admin-modeling SPA at `/MicroStrategyLibrary/apps/admin-modeling`) — iframe structure, entry page, credential slot, and cross-links to editor-UI topics.
**Related:** [./custom-application-banner.md](./custom-application-banner.md), [./application-url-pattern.md](./application-url-pattern.md), [./user-authoring.md](./user-authoring.md), [./attribute-editor.md](./attribute-editor.md), [./schema-lock.md](./schema-lock.md), [../library/README.md](../library/README.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## URL shape

```
# Admin-modeling SPA root (Applications list)
https://<host>/MicroStrategyLibrary/apps/admin-modeling

# Editor for a specific application (hash route inside the SPA)
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...
```

**Gotcha:** Direct navigation to `#/application/<id>/edit` does NOT render the editor — the hash route must match the full `windowId=...&editorCtx=...` shape. Prefer entering via **right-click an app row → Edit** from the Applications list, or **New Application**.

## Iframe boundary

The admin-modeling SPA runs inside its own iframe. Locale formatting, time-picker state, and modal parents all respect this boundary:

- The **User Comments save modal** is rendered in the PARENT document, not inside the iframe. Query it via `document.querySelectorAll` — see [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md).
- Locale display inside the editor does NOT inherit from the Library shell — see [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md).

## Credential slot

```
QA_WEBSTATION_<SLOT>_URL    # usually /MicroStrategyLibrary/apps/admin-modeling
QA_WEBSTATION_<SLOT>_USER
QA_WEBSTATION_<SLOT>_PASS
```

In most labs, Library and Webstation share the same admin user — caller can reuse the same slot or define both explicitly. See [../../interaction-skills/login.md](../../interaction-skills/login.md).

## Topic files

- [custom-application-banner.md](./custom-application-banner.md) — editor UI for the System Status banner: STATUS MESSAGE section on General tab, TZ dropdown, schedule time inputs, required-field UI gaps. Source: BCIN-2681.
- [application-url-pattern.md](./application-url-pattern.md) — constructing `/app/config/<id>` after Save; where to find the application ID; why editor URLs don't render the published app. Source: admin-modeling-application-url.
- [user-authoring.md](./user-authoring.md) — create/edit MicroStrategy users: iframe access, React input filling, required-field order, User Groups ag-grid, Save → User Comments modal. Source: BCFR-3695.
- [attribute-editor.md](./attribute-editor.md) — duplicate / rename / set Element display (Unlocked, Locked, Limit) for attributes; iframe map (`objectsBlade` + `attributeEditor`); full save → User Comments flow; the only browser surface that can change Element display (BI Web cannot). Source: BCIN-7624.
- [schema-lock.md](./schema-lock.md) — diagnose `Schema ... cannot be modified` 500s and the in-editor lock banner; release via Schemas page Unlock (NOT the in-editor `Enable Editing` button — that returns 400). Source: BCIN-7624.
