**Purpose:** Inject network failures into a running Library / BI Web page to exercise silent-failure UX paths. Use ONLY when there is no browser-only path to reach the error state, and only with explicit user confirmation (see [../SKILL.md](../SKILL.md) § Non-negotiables).
**Related:** [../SKILL.md](../SKILL.md), [../domain-skills/library/hierarchy-browse.md](../domain-skills/library/hierarchy-browse.md), [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md)

> **Exception, not the norm.** The SKILL.md non-negotiable forbids REST/`fetch()` calls during browser tests. The single allowed exception is **mocking a server response to simulate an error state when no browser-only path exists** — and it requires explicit user confirmation before enabling. Everything below is for that exception.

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
