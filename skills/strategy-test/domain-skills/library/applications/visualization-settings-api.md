**Purpose:** How the application `visualizationSettings` (BCIN-1140, 26.12) behaves over `/api/v2/applications` — create, update, read-back defaults — so runs can set up interactivity fixtures by API instead of the Application Editor.
**Related:** [postman/README.md](postman/README.md), [../api-patterns.md](../api-patterns.md), [../../webstation/application-editor.md](../../webstation/application-editor.md), [../../webstation/application-url-pattern.md](../../webstation/application-url-pattern.md)

## `ApplicationVisualizationSettings` in the live OpenAPI matches design §2.3 key for key: top-level maximize, showData, sort, tooltip, copyContent, visGeneralInteractivity, mapInteractivity, graphInteractivity, networkInteractivity, plus objects generalDataInteractivity {enabled, multiSelectOnMobile, keepOnlyAndExclude, drill, replaceWith, dataLabels} and gridInteractivity {enabled, freezeColumn, pinColumn, hideColumn, showHideTotals}. A server whose schema lacks the new keys is pre-26.12.

```bash
curl -s -x http://10.27.7.110:8080 "$LIB/api/openapi.json?visibility=all" \
 | node -e 'const j=JSON.parse(require("fs").readFileSync(0));console.log(Object.keys(j.components.schemas.ApplicationVisualizationSettings.properties))'
```

Evidence: 2026-11-07 — tec-l-1183620, tec-l-1174208 and tec-l-1219758 publish the full schema; tec-l-1169881 (mcg, up 1874 h) publishes `showData` without the new keys and can serve as the pre-26.12 control.

## `POST /api/v2/applications` returns 204 with no body and no Location header; find the new ID by listing and matching the name. Build the POST body from a GET of an existing application (the default "Strategy" app) minus server fields (id, dates, objectVersion, ownerId, isDefault, tenant*, accessGranted, minver4write, managed), with a new `name` and `objectNames: []` — the schema requires `name`, `objectAcl`, `objectNames`.

```text
GET  /api/v2/applications                         -> pick isDefault
GET  /api/v2/applications/<defaultId>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL
POST /api/v2/applications?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL   body = cleaned copy + name + visualizationSettings  -> 204
GET  /api/v2/applications                         -> find by name -> id
DELETE /api/v2/applications/<id>                  -> 204
```

Evidence: run 20261107-1616 (BCIN-1140 authoring) created six fixtures and one throw-away application this way; `capture/requests.jsonl` in that run holds every call.

## On read-back the server writes out every missing BCIN-1140 key inside a stored object as `true`, but leaves an absent `visualizationSettings` absent and does not add the 24.12 keys. A PUT of `{generalDataInteractivity:{enabled:false}}` reads back with all five children `true`, so the client-side "child absent → use group `enabled`" fallback cannot be reached with server data.

```text
PUT  {"generalDataInteractivity":{"enabled":false},"gridInteractivity":{"enabled":false,"showHideTotals":true}}
GET  -> sort/tooltip/copyContent/visGeneralInteractivity/map/graph/network: true;
        generalDataInteractivity: {enabled:false, multiSelectOnMobile:true, keepOnlyAndExclude:true, drill:true, replaceWith:true, dataLabels:true}
        gridInteractivity:        {enabled:false, freezeColumn:true, pinColumn:true, hideColumn:true, showHideTotals:true}
        (no maximize / showData keys)
PUT  {"maximize":false,"showData":false}  -> GET returns those two false and every new key true
no visualizationSettings in the POST       -> GET returns visualizationSettings: null
```

Evidence: APP_BCIN1140_ParentFallback (9EA9FF21E40E445BA5E7BC6CFFFFC246), APP_BCIN1140_Legacy2412 (BB9081C801D2490391346522E1690A58) and APP_BCIN1140_AllOn (AEE8936C93F14136BE7C0AB8340A727F) on tec-l-1183620, 2026-11-07. Whether the `true` children are stored or only filled on read is not established; a consumer test of the group fallback must check what the client actually receives.

## The default "Strategy" application on tec-l-1183620 has every `exportSettings.reportSettings.*Settings.enabled` false, so fixtures copied from it inherit disabled report exports; a test of "export follows Share" must set export settings explicitly.

Evidence: GET C2B2023642F6753A2EF159A75E0CFF29 (isDefault, name "Strategy"), 2026-11-07.

## Map a viz to its REST `visualizationType` before writing per-type fixtures: the names do not match the UI labels. Modern Grid = `microcharts`, ESRI map = `google_map`, Google Map v2 = `google_maps_v2`, Mapbox = `geospatial_service`.

Evidence: read-only REST of two BCIN-1140 dashboards on tec-l-1183620 (26.12), owner-confirmed 2026-11-11.

## Use "Library as home" for application fixtures on 26.12: "Dashboard as home" has known redirect issues. With Library as home a consumer finds dashboards only in its own Library, so add every test object to each tester account's Library.

Evidence: owner guidance for BCIN-1140 fixtures, 26.12 (2026-11-11).
