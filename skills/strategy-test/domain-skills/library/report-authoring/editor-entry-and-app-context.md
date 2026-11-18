**Purpose:** Entering the Library report editor when the custom-application context matters — which load carries `applicationId`, why consumption → Edit is the representative entry under a custom app, and the Edit click that sometimes does not register.
**Related:** [./README.md](./README.md), [./panels-and-grid.md](./panels-and-grid.md), [../report-editor.md](../report-editor.md), [../consumption-view.md](../consumption-view.md), [../applications/README.md](../applications/README.md), [../../webstation/application-url-pattern.md](../../webstation/application-url-pattern.md)

## The editor sends `applicationId` only on a full page load; consumption → Edit sends none

A full load (direct `/edit` URL, blank Create New report, reload) creates the editor instance with `POST api/model/reports/<id>/instances?…&applicationId=<appId>`. Clicking Edit in the consumption view reuses the client's loaded app context and sends no `applicationId`. A step that says "record the editor's applicationId" must name the full-load request; on the Edit path, prove the app from the URL instead.

```text
playwright-cli network --clear
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/config/<appId>/<projId>/<reportId>/edit'
playwright-cli network --filter 'instances?'   # full load => POST …/instances?…&applicationId=<appId> => 201
# consumption -> Edit: the same filter shows no applicationId; assert the app from the URL instead:
playwright-cli --raw eval '() => location.pathname.includes("/app/config/<appId>/")'
```

## Under a custom app, enter through consumption → Edit when app settings matter, and gate the Edit click on the URL

On Library 11.6.1200.00452, a full load of the direct `/edit` URL under a custom app whose Remove Objects setting is "report" sent the right `applicationId` but removed objects from the grid only (the app setting was not applied; filed as a product issue in the run). Entering through the app's consumption view and clicking Edit applied the setting. Treat direct-URL results under a custom app as unrepresentative until that is fixed.

The first Edit click on a freshly loaded consumption page (seen after a fresh sign-in) sometimes does not register. Wait for the consumption render to finish, click, and retry until the editor is up.

```bash
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/config/<appId>/<projId>/<reportId>'
# ready: Edit present AND execution finished
#   !!document.querySelector("[data-feature-id=navbar-authoring-enter]") && !document.querySelector("[data-feature-id=content-execution-cancel]")
for t in 1 2 3; do
  playwright-cli click '[data-feature-id=navbar-authoring-enter]'; sleep 4
  r=$(playwright-cli --raw eval '() => !!document.querySelector("[data-feature-id=report-authoring-toolbar-undo]") && document.querySelectorAll(".object-card-item-unit").length > 0')
  [ "$r" = true ] && break   # editor up; otherwise the click did not register, click Edit again
done
```

Evidence: BCIN-6386 run `output/qa-test-run/BCIN-6386/runs/20261117-1439` (tec-l-1183620, Library 11.6.1200.00452 / About 11.6.1200.01129): `test-results.md` § Notes for next time; `audit/I-03.md` (direct `/edit` URL under `APP_BCIN6386_ReportMode`, startup `POST …/instances?…&applicationId=157849E0A61E4CE4947F2CB55B1A0C81` => 201, grid-only removal 3 of 3 for the coordinator); lane helper `work/g5a/h.sh` (`openrep` retries the Edit click up to three times).
