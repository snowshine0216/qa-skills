**Purpose:** Session lifecycle on the MicroStrategy Intelligence Server — 30-min inactivity timeout, `JSESSIONID` cookie, session-expired modal selector, re-auth pattern.
**Related:** [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md), [./login.md](./login.md), [./uploads.md](./uploads.md)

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
2. Re-authenticate via /api/auth/login (see ../domain-skills/library/api-patterns.md).
3. Retry the failed operation.
4. After re-login, the previous page state may be lost — navigate back to the feature under test.
```

## Long-running operations

Imports, report runs, and other long-running actions are vulnerable to session timeout — a 40-minute import that started successfully will fail partway through. For these cases, factor in a **proactive re-auth** before the 30-minute window elapses, or run the operation via the API with a fresh token.

## Why you can't read the cookie from JS

`document.cookie` won't show `JSESSIONID` because of the `HttpOnly` flag. This is intentional — don't try to work around it. If you need to inspect the cookie value, use `playwright-cli cookie-get JSESSIONID` or `playwright-cli cookie-list` — these access the browser cookie store directly and work for HttpOnly cookies.

## TODO

- [ ] BI Web session behavior (if it differs from Library).
- [ ] Webstation session scope vs Library session — same `JSESSIONID` in the tested lab; confirm across deployments.

## Evidence

BCIN-2681 — 214 lines of operational knowledge; session-expired-dialog selector verified.
