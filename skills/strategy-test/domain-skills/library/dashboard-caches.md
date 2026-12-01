**Purpose:** Library dashboard caches: how to look for a server cache in Workstation web Caches, how the editor-to-consumption switch builds one, and which request marks that switch.
**Related:** [./README.md](./README.md), [./dashboard-authoring/lifecycle.md](./dashboard-authoring/lifecycle.md), [../webstation/README.md](../webstation/README.md), [../webstation/application-editor.md](../webstation/application-editor.md)

## Check for a dashboard cache in Workstation web Caches: open `#/caches`, filter by the dashboard name (and owner). No row means no cache was created. Prove the filter works with a control filter that returns rows.

```text
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/caches"   # Caches > Contents
# filter by dashboard name; 0 rows + a control filter with rows => no cache for this dashboard
```

A non-admin service account can see a blank Caches page (plugin load error); an Administrator can read it. A blank page is not "no cache".

Evidence: tec-l-1183620, MicroStrategy Tutorial, owner-supplied route (2026-11-28).

## Leaving the dashboard editor for consumption (`switchToConsumptionMode()`) builds a data cache from the current Mojo document model (`mstrApp.rootCtrl.docCtrl.model`) so consumption matches the editor, and recreates the dossier instance with `enableParallelRendering:true` and `persistViewState:true`.

The seamless switch, and so the cache, happens only when ALL of these hold:

- the object is a dossier (dashboard);
- its View in Library property "Always open with the last saved dashboard" is off;
- the user did not discard changes (closing the editor without saving, `EXIT_EDIT_CASE.CHANGES_DISCARDED`, prevents it);
- "Keep the object prompted" was not chosen on save;
- the editor is not in pause mode.

Library Mobile (iOS) offline caches are a different mechanism (pre-configured, downloaded with `backgroundExecution` on `ExecuteDossierRequest`), not part of this web cache.

Source: owner, design notes for the consumption switch (2026-11-28).

## `initialPageKey` in the instance-create body is what marks the switch request. Edit > Save > the editor's X deletes the editor instance and sends `POST /api/dossiers/<id>/instances` with `persistViewState:true`, `enableParallelRendering:true`, `enablePreExecutionFilters:true` and `initialPageKey:<page>`. Opening from Library Home sends the same two flags without `initialPageKey`.

```text
playwright-cli network --clear
# Edit -> Save -> X (close editor)
playwright-cli network --filter "dossiers/.*/instances" --request-body
# switch: body has initialPageKey ; Home open: no initialPageKey
```

- Closing an editor that was opened by the `/edit` URL goes to Library Home, not consumption, and sends a `jsonCache` call instead. Enter the editor from consumption to exercise the switch.
- Every new instance reported an all-zero page cache id, with no instance reuse between editor and consumption, and the switch produced no Caches row for the dashboard.

Evidence: tec-l-1183620, Connect Live dashboard on MicroStrategy Tutorial (2026-11-28).

## Open questions (unconfirmed; ask the owner or developer before relying on them)

- Whether the switch cache appears as a row in Workstation Caches (`#/caches`) at all. Do not use Caches as the oracle for this path until confirmed.
- What signal proves the server reused a consumption cache in authoring.
