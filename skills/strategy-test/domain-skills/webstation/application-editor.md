**Purpose:** The Workstation SPA's Application (admin-modeling) editor — how to reach it, and the whole-plugin load failure that reads as an access denial.
**Related:** [README.md](README.md), [subscription-monitor.md](subscription-monitor.md), [application-url-pattern.md](application-url-pattern.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md)

## Open one application's editor: filter the list by ID inside the `applicationSmartFolderKey` iframe, then right-click the name cell > Edit

The Applications list renders in iframe `applicationSmartFolderKey`; on a fresh load allow 20–30 s before it has rows. Do not scroll for the app: fill the FILTER panel's `textbox "ID"`, Apply, then right-click the name cell and choose `menuitem "Edit"` (localized: German "Bearbeiten"). The editor tabs include "Report Settings"; its Information Display grid headers are `columnheader` names in the snapshot.

```bash
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/application"
playwright-cli --raw eval '() => !!document.querySelector("iframe#applicationSmartFolderKey, iframe[name=applicationSmartFolderKey]")'   # poll until true, then snapshot
playwright-cli fill <ref:textbox "ID"> <APP_ID>; playwright-cli click <ref:button "Apply">
playwright-cli click <ref:name cell> right; playwright-cli click <ref:menuitem "Edit">
```

Evidence: BCIN-10865 verify, tec-l-1183620 (2026-11-19).

## Inside an application's editor (26.12): click or double-click on the list name only selects or renames it, so always use right-click > Edit. The editor renders in iframe `#homeScreenConfigEditor`; drive it with `playwright-cli run-code` + `frameLocator`. Visualization Settings is its own left-nav item, and Maximize Visualization and Show Data are children of its Visualization General Interactivity group.

```js
// playwright-cli run-code
async page => {
  const ed = page.frameLocator('#homeScreenConfigEditor');
  await ed.getByText('Visualization Settings', { exact: true }).click();
}
```

Evidence: Workstation web via `/apps/workstation/` (trailing slash) > sidebar Applications, 26.12, tec-l-1183620 (2026-11-07).

## On 26.12 the Workstation web UI language did not follow the browser locale (de-DE) or the Library "My Language" preference; the whole shell stayed English. Probably it follows the Intelligence Server user language (unverified; earlier builds have shown a German shell, see below). Do not use Workstation to check a browser-locale scenario.

Evidence: 26.12, tec-l-1183620 (2026-11-07).

## On webVersion 11.6.0800.00318J the `admin-modeling` app slug now returns a genuine Tomcat server-side 404 (`HTTP Status 404 - Not Found`, not an app-level access-denied page) — the route was renamed to `workstation` (already partially documented at `domain-skills/webstation/README.md`, but the `admin-modeling` URL used in BCIN-8171's "prior knowledge" section is now stale and should be corrected repo-wide). Separately, on the SAME build, navigating to `/apps/workstation/#/application` OR `/apps/workstation/#/objects` renders the full Workstation shell/nav (all admin categories visible: Objekte, Daten, Projekte, Abonnements, Unternehmenssicherheit, Historie, Ressourcen) but the actual content pane for BOTH routes stays permanently blank — console shows `Error processing plugin: Error: Unknown variable dynamic import: ../../../../plugins/workstation-web/workstation.json` on every route, and `network` confirms no `/api/v2/applications` (or any objects-list) request is ever fired. This reproduces identically on reload and across two different routes, i.e. it is a client-bundle load failure for the whole `workstation-web` plugin (not a route-specific or role-specific gate) — do not conclude "access denied" from this signature; it blocks reaching ANY workstation-web content for ANY role until the plugin resolves.

```text
playwright-cli goto ".../MicroStrategyLibrary/apps/workstation/#/application"
playwright-cli console 2>&1 | grep "Unknown variable dynamic import"
playwright-cli network 2>&1 | grep -c "api/v2/applications"   # 0 => plugin never even queried the API
```

Evidence: BCIN-8171 scenario-35 retest, webVersion 11.6.0800.00318J, tec-l-1183620
