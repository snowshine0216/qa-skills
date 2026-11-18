**Purpose:** Inject network failures or mocked responses (such as a privilege set) into a running Library / BI Web page to exercise silent-failure and privilege-gated UX paths. Use ONLY when there is no browser-only path to reach the state, and only with explicit user confirmation (see [../SKILL.md](../SKILL.md) § Non-negotiables).
**Related:** [../SKILL.md](../SKILL.md), [../domain-skills/library/hierarchy-browse.md](../domain-skills/library/hierarchy-browse.md), [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md), [../domain-skills/library/report-authoring/panels-and-grid.md](../domain-skills/library/report-authoring/panels-and-grid.md), [./named-session.md](./named-session.md)

> **Exception, not the norm.** The SKILL.md non-negotiable forbids REST/`fetch()` calls during browser tests. The single allowed exception is **mocking a server response to simulate an error state when no browser-only path exists** — and it requires explicit user confirmation before enabling. Everything below is for that exception.
## For SIMULATING an HTTP STATUS (e.g. a real 500/403 on the folder access-check), use playwright-cli's native context-level 'route <pattern>' verb rather than the Response.prototype.json/.text monkey-patch. Unlike the prototype patch (which only corrupts the decoded BODY and is wiped by every full navigation/goto), a context route survives navigation and returns a genuine status code the app branches on. Restore with 'playwright-cli unroute'. Discovering the target endpoint: install a non-failing Response.prototype.json logger that pushes this.url, then trigger a CLIENT-SIDE folder click (a goto wipes the logger). The Library folder access-check is GET /api/folders/{oid}?type=3,8,55,18,14084,10,1024,257&extraInclusion=CARDS.

```text
playwright-cli route '**/api/folders/<oid>*' --status 500 --content-type application/json --body '{"code":"ERR001","message":"Internal Server Error"}'; playwright-cli route-list; # ...navigate...; playwright-cli unroute  # verify served via: playwright-cli requests | grep 'api/folders/<oid>' => [500]
```

Evidence: scenario-13 an earlier run, playwright-cli route verb on tec-l-1265449.
## To distinguish a TRUE network-drop from an HTTP-error in the Library Browse-Folders tree, use 'playwright-cli network-state-set offline' (then 'online') rather than a route 500. They exercise DIFFERENT app error branches: offline lazy-expand => 'Server Error / The server is currently unreachable. / Try Again' (retry branch, recoverable in-place once online), whereas route --status 500 on the same folder oid => 'Application Error / Sorry, an error has occurred / OK / Send Email' (no retry). The lazy child-fetch endpoint is the same folder access-check GET /api/folders/{oid}?type=3,8,55,18,14084,10,1024,257&extraInclusion=CARDS used for the initial deep-link; expanding a collapsed .mstrd-FolderTreeRow fires it for that node's oid.

```text
playwright-cli network-state-set offline; /* click row .mstrd-FolderTreeRow-toggleIcon for an uncached collapsed folder */ => MessageBox 'The server is currently unreachable.' + 'Try Again'; playwright-cli network-state-set online; /* click Try Again */ => tree restores. Restore-online BEFORE clicking Try Again or the retry re-fails.
```

Evidence: Library 26.07 tec-l-1265449 as aexpm, scenario-50 attempt 1. Used playwright-cli 'network-state-set offline|online' (native context toggle) to simulate a true network drop for a Browse-Folders lazy child-node expand, contrasted with the 'route --status 500' body-level mock.
## Folder Browsing description persist is PUT /api/objects/{oid}?type=3; intercept that method+path, not a method-blind CLI route on **/api/objects/**.

```text
await page.route('**/*', async route => { const r=route.request(); if ((r.method()==='PUT'||r.method()==='PATCH') && /\/api\//.test(r.url()) && !/\/api\/auth\//.test(r.url())) { await route.fulfill({status:500, contentType:'application/json', body: JSON.stringify({code:'ERR001', message:'Internal Server Error'})}); return; } await route.continue(); });
```

Evidence: Browse Folders CubeReport save with a method-filtered page.route fulfilled PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 as HTTP 500. page.__qaIntercepted length 1. C3 requestfinished status=500 on the same URL. playwright-cli route-list does not list run-code routes.
## To fail Browse Folders grid reload after a successful description persist, use a method-filtered page.route that 500s GET /api/folders/* and continues PUT /api/objects.

```text
await page.route('**/*', async route => { const r=route.request(); if (r.method()==='GET' && /\/api\/folders\//.test(r.url()) && !/\/api\/auth\//.test(r.url())) { await route.fulfill({status:500, contentType:'application/json', body: JSON.stringify({code:'ERR001', message:'Internal Server Error'})}); return; } await route.continue(); });
```

Evidence: run-code page.route('**/*') fulfilled GET /MicroStrategyLibrary/api/folders/2AF674FCA44DBE7684763BAC98F69C2B?...extraInclusion=BULK_EXPORT as HTTP 500 while continuing PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 (status 200). page.__qaIntercepted length 1. C3 requestfinished status=500 on the folders URL. playwright-cli route-list does not list run-code routes. Restored with page.unroute('**/*').
## A description/rename persist exclusion unit proves retry, process-restart, and queue-pressure were not injected by asserting CLI route-list empty, navigator.onLine true, and no window.__qaIntercepted — without installing page.route or network-state-set offline.

```text
playwright-cli route-list; playwright-cli --raw eval '() => ({online:navigator.onLine, intercept:typeof window.__qaIntercepted})'
# expect: No active routes; online true; intercept undefined
# do not call: playwright-cli route, network-state-set offline, page.route, or session close/reopen
```

Evidence: scenario-57 on session qa-an earlier run-w4 against tec-l-1183620 Library. playwright-cli route-list printed 'No active routes' before Browse Folders and after CubeReport Home and Folder item-info. navigator.onLine was true. window.__qaIntercepted was undefined. No page.route, CLI route, or network-state-set offline was installed. CubeReport oid 0368EE7E4A40D6122366C5B0B6A5025A stayed named CubeReport with empty description (Home Add description; folder grid Description cell empty). Authoring stayed closed (/app, no /edit).
## Mock Library privileges by routing `GET api/sessions/privileges` with an edited copy of the real body, then full-navigate

The Library client reads privileges from `GET api/sessions/privileges` (fired twice per full page load, shaped `{privileges:[{id:"<n>", isUserLevelAllowed, projects:[{id, isAllowed}]}]}`). Routing an edited body changes privilege-gated UI with no REST call; for example, the report editor's REPORT OBJECTS panel needs 219. This is a mock: use it only with explicit user confirmation (see the exception note above).

```bash
# 1. capture the real body around a reload (save the returned JSON as real.json)
playwright-cli run-code "async page => { const [r] = await Promise.all([page.waitForResponse(r => r.url().includes('/api/sessions/privileges')), page.reload()]); return await r.text(); }"
# 2. edit only the entries under test; "user level only" = isUserLevelAllowed true + every project false
jq '.privileges |= map(if .id == "219" then .isUserLevelAllowed = false | .projects |= map(.isAllowed = false) else . end)' real.json > variant.json
# 3. route, check route-list shows 1 route, then FULL navigation (the first routed load can take ~30 s)
playwright-cli route '**/api/sessions/privileges' --content-type application/json --body "$(cat variant.json)"
playwright-cli goto '<consumption URL>'   # then enter the editor via Edit
# restore: playwright-cli unroute; route-list => "No active routes"; full load again
```

Evidence: BCIN-6386 run `output/qa-test-run/BCIN-6386/runs/20261117-1439` (tec-l-1183620, Library 11.6.1200.00452): `audit/cases/TC-28.md` (real body 317 entries × 13 projects captured with `run-code` + `page.waitForResponse`; seven variants built with `jq`, only entries 70/73/219 changed; variants without 219 rendered no REPORT OBJECTS list); `test-results.md` § Notes for next time. Owner-approved mock.

## `playwright-cli route` cannot filter by HTTP method; use `run-code` `page.route` with a `request().method()` check, which `route-list` does not show

A CLI `route` matches every method on the URL pattern, so a PUT-only failure also breaks the GETs on the same path. Install method-filtered routes with `run-code` (examples above). `route-list` lists only CLI routes, so "No active routes" does not prove that no `page.route` is installed: verify on the network log instead, and remove the route with `page.unroute`. A `run-code` route that delays a save can close the named session ([./named-session.md](./named-session.md)).

```text
playwright-cli run-code "async page => { await page.route('**/api/model/reports/*', async route => { if (route.request().method() === 'PUT') return route.fulfill({ status: 500, contentType: 'application/json', body: '{\"code\":\"ERR001\"}' }); return route.continue(); }); }"
# verify on the wire, not with route-list: playwright-cli network --filter 'api/model/reports' => [PUT] … => [500]
# restore: playwright-cli run-code "async page => { await page.unroute('**/api/model/reports/*'); }"
```

Evidence: BCIN-6386 run `output/qa-test-run/BCIN-6386/runs/20261117-1439`: `test-results.md` (TC-20: owner-approved PUT-only 500 on `PUT api/model/reports/<id>?showExpressionAs=tree&showAdvancedProperties=true`, installed with `run-code` `page.route`; `route-list` did not list it).

## Why `window.fetch` / XHR wrapping does NOT work in this app

MicroStrategy's frontend captures a **closed-over reference** to the original `fetch` at module init. Overriding `window.fetch` (or wrapping `XMLHttpRequest.prototype.send`) AFTER the page has loaded has no effect — the framework's request layer already holds its own reference.

```javascript
// THIS DOES NOT INJECT FAILURES — the framework's captured fetch is still the original.
const origFetch = window.fetch;
window.fetch = (...args) => Promise.reject(new Error('mock'));
```

## Working pattern — patch `Response.prototype.json` / `.text`

Patch the **response-side** decode methods. The framework still calls the real network, but the body-decoder it ultimately invokes is the prototype method you've replaced:

```javascript
const RealJson = Response.prototype.json;
const RealText = Response.prototype.text;

function shouldFail(res) {
  return res.url.includes('/dataExplorer');   // narrow to the endpoint you want to break
}

Response.prototype.json = function () {
  if (shouldFail(this)) return Promise.reject(new TypeError('Simulated network failure'));
  return RealJson.call(this);
};
Response.prototype.text = function () {
  if (shouldFail(this)) return Promise.reject(new TypeError('Simulated network failure'));
  return RealText.call(this);
};
```

Narrow `shouldFail` to the smallest URL pattern that triggers the UX you're testing. Broad patches break unrelated requests (auth refresh, telemetry, app shell) and look like a session loss instead of the failure mode you wanted.

## Restoring `Response.prototype` — needs a same-origin iframe

Stashing the originals on `window` works UNTIL navigation. A safer restore copies the originals back from a same-origin iframe's `contentWindow.Response.prototype`:

```javascript
const f = document.createElement('iframe');
f.src = 'about:blank';
document.body.appendChild(f);
const Pristine = f.contentWindow.Response.prototype;
Response.prototype.json = Pristine.json;
Response.prototype.text = Pristine.text;
f.remove();
```

Always restore at the end of the scenario, even if the test failed mid-way — leaked patches affect the next scenario.

## Library hierarchy Data Explorer — endpoints

```
GET  /MicroStrategyLibrary/api/.../attributes?includeBrowsingInfo=true   # hierarchy entry
POST /MicroStrategyLibrary/api/hierarchies/{HIERARCHY_GUID}/dataExplorer  # per-level element fetches
```

The element-list endpoint is the one to patch for scenarios 84 / 86 / 87 (Geography full-fetch, mid-scroll incremental, search-request failure).

## Cache contract — re-click does NOT re-fetch

The Data Explorer caches element-list responses **client-side**. Once an attribute has been clicked successfully, re-clicking the same attribute renders from cache and does NOT issue a new POST.

To force a fresh fetch (e.g., to retry under the patch after a successful warm-up):

```
navigate UP to the parent level → re-click the attribute
```

This is the only browser-only way to invalidate the per-attribute cache from the panel.

## Verification — what to assert

After the patched click, assert against the actual DOM state, not on the absence of a thrown error:

- toolbar shows `Total: 0 Object`
- panel body is empty (no rows)
- no error banner, no Retry button (the silent-failure UX gap the test is meant to expose)

Always take a screenshot alongside the snapshot — the "silent" failure is visual.

## Evidence

BCIN-7624 scenarios 84 (full element-fetch failure), 86 (incremental fetch failure mid-scroll), 87 (search-request failure) all reproduced via `Response.prototype.json` monkey-patch against `/dataExplorer`. `window.fetch` and `XMLHttpRequest` overrides were tried first and did not inject failures on this build (tec-l-1183620, 26.06).
