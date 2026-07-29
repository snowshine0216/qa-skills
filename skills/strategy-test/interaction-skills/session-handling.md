**Purpose:** Session lifecycle on the MicroStrategy Intelligence Server — 30-min inactivity timeout, `JSESSIONID` cookie, session-expired modal selector, re-auth pattern.
**Related:** [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md), [./login.md](./login.md), [./uploads.md](./uploads.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.

## Lifecycle

- Session timeout is **30 minutes by default** (configurable in MicroStrategy admin).
- The `JSESSIONID` cookie is set by the MicroStrategy Intelligence Server on login.
- In production environments the cookie is `HttpOnly` and `Secure` — not accessible to JS, which is correct behavior (session tokens must not leak via XSS).
- When a session expires mid-test, all API calls return **HTTP 401** and the browser shows a modal: "Session expired. Please log in again."

## Selector for the session-expired modal

```javascript
document.querySelector('div.mstr-session-expired-dialog');
```

Verified stable in BCIN-2681.

## Recovery pattern

```
1. Catch 401 response (on an API call) OR detect the session-expired modal.
2. Re-authenticate via the UI login flow — see ./login.md. Only fall back to
   POST /api/auth/login (see ../domain-skills/library/api-patterns.md) as a
   last resort, and only with explicit user confirmation (see SKILL.md § Non-negotiables).
3. Retry the failed operation via the UI.
4. After re-login, the previous page state may be lost — navigate back to the feature under test.
```

## Long-running operations

Imports, report runs, and other long-running actions are vulnerable to session timeout — a 40-minute import that started successfully will fail partway through. For these cases, factor in a **proactive re-auth** via the UI login flow before the 30-minute window elapses. Retrying the operation itself always goes through the UI — driving it via the REST API is the same forbidden-by-default exception as API re-auth above.

## Why you can't read the cookie from JS

`document.cookie` won't show `JSESSIONID` because of the `HttpOnly` flag. This is intentional — don't try to work around it. If you need to inspect the cookie value, use `playwright-cli cookie-get JSESSIONID` or `playwright-cli cookie-list` — these access the browser cookie store directly and work for HttpOnly cookies.

## TODO

- [ ] BI Web session behavior (if it differs from Library).
- [ ] Webstation session scope vs Library session — same `JSESSIONID` in the tested lab; confirm across deployments.

## Evidence

BCIN-2681 — 214 lines of operational knowledge; session-expired-dialog selector verified.

## The `X-MSTR-AuthToken` capture hook (see the sibling SUB_SnapshotByFormat entry) is **destroyed by every `playwright-cli goto`** — the page context is replaced, so `window.__hdr` comes back `undefined` and the next mutating `fetch` dies with `TypeError: Cannot read properties of undefined (reading 'X-MSTR-AuthToken')` rather than a 401. Worse, **re-installing the hook is not enough**: the trigger click must be one that actually issues a fresh API request. On a re-navigated Library home, `[data-feature-id="library-sidebar-bookmarks"]` served from the SPA cache fired **no** request and left `window.__hdr` as `{}`; `[data-feature-id="library-sidebar-snapshots"]` did fire and captured the token immediately. On a dossier page, `[data-feature-id="navbar-share"]` fires nothing at all. Sequence the run so that every mutating call happens **before** the next `goto`, or budget a re-harvest (install hook -> click a cache-cold sidebar entry -> read `window.__hdr`) after each one.

```text
# after ANY goto, re-install the hook then click a CACHE-COLD sidebar entry
playwright-cli --raw eval '() => { window.__hdr={};
  const os=XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader=function(k,v){ if(/authtoken/i.test(k)) window.__hdr[k]=v; return os.apply(this,arguments); };
  const of=window.fetch;
  window.fetch=function(i,init){ const hs=(init&&init.headers)||{};
    if(hs&&hs.forEach) hs.forEach((v,k)=>{ if(/authtoken/i.test(k)) window.__hdr[k]=v; });
    else Object.keys(hs).forEach(k=>{ if(/authtoken/i.test(k)) window.__hdr[k]=hs[k]; });
    return of.apply(this,arguments); };
  return {installed:true}; }'
playwright-cli click '[data-feature-id="library-sidebar-snapshots"]'   # fires a request; bookmarks may not
playwright-cli --raw eval '() => window.__hdr'    # must be non-empty BEFORE any PUT/POST/DELETE
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotLegacySendContent), Library 26.08 on tec-l-1183620.
