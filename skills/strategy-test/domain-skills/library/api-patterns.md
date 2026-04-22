**Purpose:** MicroStrategy Library REST API patterns — auth + X-MSTR-AuthToken, GET-modify-PUT roundtrip, timezone validation, objectVersion staleness. Use this file as the API fallback when the admin-modeling UI blocks required-field clearing.
**Related:** [./system-status-banner.md](./system-status-banner.md), [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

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

When the admin-modeling UI blocks clearing a required field (banner text, schedule window), use GET-modify-PUT with the empty string in the relevant slot. This is the fallback the editor cannot provide — see [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md) § Required-field UI gap.

## Session expiry

Session cookies behave per [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md). 30-min inactivity → 401 on API calls → re-login.

## Evidence

BCIN-2681 sc-17 (auth discovery), sc-17 cleanup (ERR006 against malicious TZ values), sc-30 (null-trio key drop), all API-fallback scenarios (sc-05, sc-06, sc-12, sc-15).
