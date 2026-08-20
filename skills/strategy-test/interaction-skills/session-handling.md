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
## Clearing HttpOnly JSESSIONID then saving a Library Home shortcut rename 401s PUT /api/dossierPersonalView and hard-redirects to /auth/ui/loginPage; div.mstr-session-expired-dialog is not shown.

```text
playwright-cli cookie-delete JSESSIONID; playwright-cli click '[data-feature-id=library-item-info-save-name]'; /* PUT /api/dossierPersonalView => 401; location.href ends /auth/ui/loginPage; document.querySelector('div.mstr-session-expired-dialog') === null */
```

Evidence: Lane qa-an earlier run-w3 as ai-admin-3. Library Home CubeReport item-info rename filled an earlier run CubeReport session-rename then playwright-cli cookie-delete JSESSIONID (HttpOnly cookie store). Click library-item-info-save-name issued PUT /MicroStrategyLibrary/api/dossierPersonalView status 401 postData {sourceObjID:066ED985E845FFD618813AA26C55B66A, targetName:an earlier run CubeReport session-rename}. App navigated to /MicroStrategyLibrary/auth/ui/loginPage (title Log in - Library, #loginForm present). document.querySelector('div.mstr-session-expired-dialog') was null; no class matching session/expired. After re-login as ai-admin-3, Home tile and item-info title remained CubeReport (draft count 0).
## Folder Browsing Rename session expiry does not show div.mstr-session-expired-dialog; a 401 persist hard-navigates to /auth/ui/loginPage and discards the unsaved name.

```text
playwright-cli cookie-delete JSESSIONID; playwright-cli cookie-delete iSession;
playwright-cli press Enter  # on .mstrd-DossierItemRow-folderObjectRename input.mstr-rc-input
# => PUT /api/objects/{oid}?type=3 status 401; location /MicroStrategyLibrary/auth/ui/loginPage
# document.querySelector('div.mstr-session-expired-dialog') === null
```

Evidence: After clearing HttpOnly JSESSIONID and iSession from the cookie store (document.cookie would not see them), Enter on the Folder Browsing rename input sent PUT /api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 401. The SPA then hard-navigated to /MicroStrategyLibrary/auth/ui/loginPage (title Log in - Library, #loginForm visible). document.querySelector('div.mstr-session-expired-dialog') was false before and after navigation. Hidden leftover .mstrd-MessageBox text was 'title desc OK' (not visible). Draft name was not persisted: after re-login as ai-admin-4, folder grid exact CubeReport count 1 and CubeReport-session-draft count 0, item-info title CubeReport same oid.
## Clearing HttpOnly JSESSIONID and saving a Library item-info description does not show div.mstr-session-expired-dialog; the PUT returns 401 and Library redirects to /auth/ui/loginPage. The draft is not persisted.

```text
playwright-cli cookie-delete JSESSIONID
playwright-cli click '[data-feature-id=library-item-info-save-description]'
# page.on('requestfinished'): PUT /api/objects/<oid>?type=3 => 401
# location => /MicroStrategyLibrary/auth/ui/loginPage ; #loginForm present
# document.querySelector('div.mstr-session-expired-dialog') === null
```

Evidence: Browse Folders CubeReport item-info had an unsaved description textarea. After clearing HttpOnly JSESSIONID (iSession cookie remained) and clicking [data-feature-id=library-item-info-save-description], page.on('requestfinished') recorded PUT /MicroStrategyLibrary/api/objects/0368EE7E4A40D6122366C5B0B6A5025A?type=3 status 401 with body {"description":"an earlier run CubeReport session-draft"}, then POST /api/auth/logout 401. The page navigated to /MicroStrategyLibrary/auth/ui/loginPage with #loginForm. document.querySelector('div.mstr-session-expired-dialog') was null; body text had no 'session expired'. After re-login as ai-admin-2, folder grid description cell for CubeReport was empty and item-info descText was null.
