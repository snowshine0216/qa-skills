**Purpose:** MicroStrategy Library REST API patterns — auth + X-MSTR-AuthToken, GET-modify-PUT roundtrip, timezone validation, objectVersion staleness. Use this file as the API fallback when the workstation UI blocks required-field clearing.
**Related:** [./system-status-banner.md](./system-status-banner.md), [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md), [./collaboration/moderation-api.md](./collaboration/moderation-api.md), [./applications/README.md](./applications/README.md), [./applications/visualization-settings-api.md](./applications/visualization-settings-api.md), [./embedding-settings.md](./embedding-settings.md)
## Live report SQL oracle = POST /api/v2/reports/{id}/instances then GET .../instances/{inst}/sqlView (returns {sqlStatement}); statistics are NOT included.

```text
POST /api/v2/reports/{report}/instances {} ; GET /api/v2/reports/{report}/instances/{inst}/sqlView -> {sqlStatement}
```

Evidence: On report 9D3F04067E42E947CFD2DDAC43A0C243 (daniel sql, Freeform SQL report), POST /api/v2/reports/{id}/instances (body {}) with X-MSTR-AuthToken + X-MSTR-ProjectID returned status:1 (finished) and an instanceId. GET /api/v2/reports/{id}/instances/{inst}/sqlView returned 200 {sqlStatement} containing the generated SQL plus analytical-engine calculation steps. The v1 forms (/api/reports/.../sqlView, .../sql) returned 404 ERR004. Query params ?detailed/?showStatistics/?type were ignored (always the same 136-char abbreviated body).
## Auth — POST /api/auth/login

Direct API writes require a token + session cookies. The cookie is set by the server on the login response and tied to the token.

```http
POST /api/auth/login HTTP/1.1
Host: <library-host>
Content-Type: application/json

{ "username": "<username>", "password": "<password>", "loginMode": 1 }
```

Response: HTTP 204 + `X-MSTR-AuthToken` response header. Combine that token with the session cookies for subsequent calls.

```bash
# Example via curl (for ad-hoc probes — production callers should reuse the browser session)
curl -s -i -c cookies.txt -H "Content-Type: application/json" \
  -d "{\"username\":\"$QA_LIBRARY_DEFAULT_USER\",\"password\":\"$QA_LIBRARY_DEFAULT_PASS\",\"loginMode\":1}" \
  https://<host>/MicroStrategyLibrary/api/auth/login
# Read X-MSTR-AuthToken from the response headers; use with subsequent -b cookies.txt calls.
```

**Why it matters:** This single discovery unblocked nine BCIN-2681 scenarios (sc-17 through sc-31 cleanup) where the UI could not clear required fields — see [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md).

## GET-modify-PUT roundtrip (application config)

```
GET /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL
# mutate the returned JSON in place, preserving fields you don't intend to change
PUT /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL
```

**Always include both `outputFlag` query params on PUT.** Omitting either silently drops locale or ACL state.

## Stale `objectVersion` → HTTP 500

Repeating `PUT /api/v2/applications/<id>` without a fresh `GET` between calls returns HTTP 500 because `objectVersion` is stale.

**Pattern:** always re-GET before the next PUT.

```
GET  -> use returned objectVersion
PUT  (succeeds)
GET  -> returns a new objectVersion
PUT  (succeeds, uses the NEW version)
```

## Server-side TZ validation — ERR006

`PUT /api/v2/applications/<id>` with a non-IANA `systemStatus.scheduleTimezone` returns:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json

{ "code": "ERR006", "message": "Invalid IANA timezone: <value>", "ticketId": "<uuid>" }
```

Verified against XSS, path traversal, SQL injection, and arbitrary non-zone strings. The malicious value is reflected but NOT interpreted; rejection is atomic (no partial write); `ticketId` correlates to server logs.

## `systemStatus` object — schedule-trio shape

No `scheduleEnabled` boolean. Schedule is implicit via the trio:

```jsonc
"systemStatus": {
  "enabled": true,
  "message": "Maintenance: 14:00–16:00 UTC",
  "scheduleStartUtc": "2026-04-18T14:00:00Z",   // optional
  "scheduleEndUtc":   "2026-04-18T16:00:00Z",   // optional
  "scheduleTimezone": "Europe/London"           // optional (IANA zone name)
}
```

| Trio state | Server result | Banner |
|---|---|---|
| All three null + `enabled: true` | Keys DROPPED | Renders unconditionally |
| Expired window + `enabled: true` | Keys kept | Hidden |
| Active window + `enabled: true` | Keys kept | Rendered during window |

See [./system-status-banner.md](./system-status-banner.md) for how the banner resolves these on the render side.

## Required-field UI gap → API fallback

When the workstation UI blocks clearing a required field (banner text, schedule window), use GET-modify-PUT with the empty string in the relevant slot. This is the fallback the editor cannot provide — see [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md) § Required-field UI gap.

## User & language provisioning (admin)

Patterns from provisioning Library login users each set to a base language:

- **A user's email is a `/addresses` object, NOT a create field.** `defaultEmailAddress` in the `POST /api/users` body is ignored, and it cannot be `PATCH`ed/`PUT` afterward (400/405). Set it after the user exists:

  ```http
  POST /api/users/{id}/addresses
  { "name": "Default Email", "deliveryMode": "EMAIL",
    "deviceId": "1D2E6D168A7711D4BE8100B0D04B6F0B",   // MSTR built-in "Generic Email" device
    "value": "<username>@<domain>", "isDefault": true }
  ```
  `GET /api/users/{id}` then reflects `defaultEmailAddress`.

- **`POST /api/users` must NOT include the implicit "Everyone" group** in `memberships` or it 500s ("already exists in child collection"). When duplicating a source user, copy its memberships but filter out `Everyone`.

- **`GET /api/users?...` returns a bare array OR `{ "users": [...] }`** depending on the call — handle both shapes (`Array.isArray(d) ? d : d.users`), else a probe silently reads empty.

- **Languages** (`GET /api/languages`): lists only languages **already configured in the metadata**, not the full base-language catalog. A base language has `baseLangLcid === 0`. `POST /api/languages { "baseLanguageLcid": <Windows LCID>, "name": "..." }` with an LCID not yet present **registers that base**; POSTing again against the same base creates a *derived custom* (new lcid, name suffixed " (1)"). A language's REST id equals its option `data-value` in the Preferences combobox (see [./preferences.md](./preferences.md)).

## Security roles (privilege-restricted fixtures)

- **A restricted role still needs the baseline Library privileges** `Web user` (id 18) and `Use Library Web` (id 267). Without them the user authenticates (login 204) but the SPA gets `403` on `GET /api/sessions/privileges`, `/api/v2/library` and `/api/library/shortcutGroups`, shows "No Access" and logs out before any page loads. The inherited `Everyone` role may grant nothing, so do not count on it. A safe baseline is the project's `Consumer` role privilege set minus the privilege under test (e.g. `Subscribe to Email` id 49, `Web subscribe others` id 185).
- **Edit a role's privileges with PATCH**; `PUT /api/securityRoles/{id}` returns 405, and a bare privileges array (no `operationList`) returns 400 "The Operation Info or Operation List is empty!":

  ```http
  PATCH /api/securityRoles/{id}
  {"operationList":[{"op":"replace","path":"/privileges","value":[{"id":"18"},{"id":"267"}, ...]}]}
  ```
- **Assigning a role to a user still goes through the Workstation UI** (see [../webstation/user-authoring.md](../webstation/user-authoring.md)); role privilege editing over REST works.
- **Verify as the user:** `GET /api/sessions/privileges` returns 200 and each privilege's `isAllowed` (e.g. 49 false, 267 true). Inspect with `GET /api/securityRoles/{id}` and `GET /api/users/{id}/securityRoles?projectId=<pid>`.

## Session expiry

Session cookies behave per [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md). 30-min inactivity → 401 on API calls → re-login.

## Evidence

BCIN-2681 sc-17 (auth discovery), sc-17 cleanup (ERR006 against malicious TZ values), sc-30 (null-trio key drop), all API-fallback scenarios (sc-05, sc-06, sc-12, sc-15).
