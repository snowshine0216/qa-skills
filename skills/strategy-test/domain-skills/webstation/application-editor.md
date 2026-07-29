**Purpose:** The Workstation SPA's Application (admin-modeling) editor — how to reach it, and the whole-plugin load failure that reads as an access denial.
**Related:** [README.md](README.md), [subscription-monitor.md](subscription-monitor.md)

## On webVersion 11.6.0800.00318J the `admin-modeling` app slug now returns a genuine Tomcat server-side 404 (`HTTP Status 404 - Not Found`, not an app-level access-denied page) — the route was renamed to `workstation` (already partially documented at `domain-skills/webstation/README.md`, but the `admin-modeling` URL used in BCIN-8171's "prior knowledge" section is now stale and should be corrected repo-wide). Separately, on the SAME build, navigating to `/apps/workstation/#/application` OR `/apps/workstation/#/objects` renders the full Workstation shell/nav (all admin categories visible: Objekte, Daten, Projekte, Abonnements, Unternehmenssicherheit, Historie, Ressourcen) but the actual content pane for BOTH routes stays permanently blank — console shows `Error processing plugin: Error: Unknown variable dynamic import: ../../../../plugins/workstation-web/workstation.json` on every route, and `network` confirms no `/api/v2/applications` (or any objects-list) request is ever fired. This reproduces identically on reload and across two different routes, i.e. it is a client-bundle load failure for the whole `workstation-web` plugin (not a route-specific or role-specific gate) — do not conclude "access denied" from this signature; it blocks reaching ANY workstation-web content for ANY role until the plugin resolves.

```text
playwright-cli goto ".../MicroStrategyLibrary/apps/workstation/#/application"
playwright-cli console 2>&1 | grep "Unknown variable dynamic import"
playwright-cli network 2>&1 | grep -c "api/v2/applications"   # 0 => plugin never even queried the API
```

Evidence: BCIN-8171 scenario-35 retest, webVersion 11.6.0800.00318J, tec-l-1183620
