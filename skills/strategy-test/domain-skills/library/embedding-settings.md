**Purpose:** Change Library's Embedding (allowed origins / CORS) and "Keep users logged in" settings through REST instead of the Library Admin UI, and know when the change takes effect.
**Related:** [./api-patterns.md](./api-patterns.md), [./README.md](./README.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [./export-url-allowlist.md](./export-url-allowlist.md)

> **Not the export image whitelist.** Embedding allowed origins are CORS for embedding Library in another site. They do not decide whether an image URL in a report header/footer, an HTML container or an attribute form reaches a PDF or Excel export. That is "Allow URLs to Export" (IServer `urlWhitelist`): see [./export-url-allowlist.md](./export-url-allowlist.md). BCVE-11350 tested images against Embedding and filed BCVE-11805, which dev closed as not a product issue (2026-11-20).
## Embedding settings live at PUT /api/mstrServices/library/security (admin session, 204 on success); GET on the same path reads them back.

```http
PUT <library>/api/mstrServices/library/security
Content-Type: application/json
X-MSTR-AuthToken: <token>
Cookie: <session cookies from /api/auth/login>

{ "rememberMeEnabled": false, "allowAllOrigins": false, "allowedOrigins": ["https://host-a.example", "https://host-b.example"] }
```

Login first with `POST /api/auth/login` (`loginMode: 1`, an administrator) and send both the token and the session cookies. See [./api-patterns.md](./api-patterns.md#auth--post-apiauthlogin). Success is **HTTP 204 with no body**. Any other status is a failure, and the body's `message` gives the reason (for example an invalid origin).

| Admin UI "Embedding" choice | Request body(s) |
|---|---|
| None | `{ "rememberMeEnabled": false, "allowAllOrigins": false, "allowedOrigins": [] }` |
| Specific list | one call: `{ "rememberMeEnabled": <bool>, "allowAllOrigins": false, "allowedOrigins": [ ... ] }` |
| All | **two calls**: first the "None" body, then `{ "rememberMeEnabled": <bool>, "allowAllOrigins": true }` |

`<bool>` stands for the `rememberMeEnabled` value you want ("Keep users logged in").

Evidence: web-dossier `tests/wdio/api/admin/libraryEmbedding.js` (`editLibraryEmbedding`) and the bodies in `tests/wdio/constants/customApp/customAppCustomizedEmail.js` (`security`, `all_security`, `specific_security`, `none_security`). Used by `CustomAppCustomizedEmail.spec.js` and `integrationTeams/shareBotInWebTeams.spec.js`. Admin UI equivalent: `production/src/react/src/admin/components/views/webserver/webserverActions.js`.

## "Allow all" needs the origin list cleared in a separate call first. Do not send allowAllOrigins:true together with allowedOrigins.

```text
PUT /library/security {"rememberMeEnabled":false,"allowAllOrigins":false,"allowedOrigins":[]}   # 1. clear
PUT /library/security {"rememberMeEnabled":false,"allowAllOrigins":true}                         # 2. allow all
```

The server writes `*` for `allowAllOrigins` and then overwrites `auth.cors.origins` from `allowedOrigins` whenever that key is present. So the two keys cannot travel in one call. If a stale list is left behind, GET reads back as "specific", because the server forces `allowAllOrigins:false` while the list is non-empty. The automation always sends the reset body before any other body, including before a specific list.

Evidence: comment "US126171/DE133489" in `webserverActions.js`. Every automation call site runs `editLibraryEmbedding(security)` before `all_security`, `specific_security` or `none_security`. For a "specific" list the Admin UI sends one call only (BCED-7824), so a rejected list does not erase the existing one. A separate clear call is safe for automation, but if the second call fails, the server is left with no origins.

## No Library server restart is needed. The PUT applies at runtime: poll GET until it matches, then continue.

```js
// after the 204: poll GET /api/mstrServices/library/security every 1s, timeout 30s
// match = every key you sent equals the read-back value (a missing array counts as [])
```

Automation never restarts Tomcat or Library after changing these settings. It polls GET until the read-back matches the request (1 s interval, 30 s timeout), logs out, and runs the next step straight away. For example, the custom-app email test switches Embedding between All, Specific and None inside one spec and checks the embedded host link in the mention email after each switch. The poll exists only so later steps do not race the previous value. It is not a restart wait.

**Do not be misled by the Admin UI message.** After you save the whole Library Admin "Library Server" config page, the UI shows a generic popup, "Configuration has been saved successfully! Please restart the web server for changes to take effect." (`WebServerConfigView.js`, `saveMsgTxt`). The popup covers every section on that page (Web URL, global search, Modeling Service, plugins…). It does not mean the security/embedding call needs a restart.

Evidence: `waitForLibraryEmbedding` in `tests/wdio/api/admin/libraryEmbedding.js`. `CustomAppCustomizedEmail.spec.js` makes several back-to-back embedding switches with assertions between them and no restart. A search of `tests/wdio` for `restart` near embedding/security/cookies finds nothing. Gap: the Java server source is not in web-dossier, so "applies at runtime" comes from automation behavior, not from server code. If a CORS/iframe check still shows the old origin after GET matches, open a fresh browser context first (the old session may hold earlier responses) before you suspect the server.

## Sibling settings use the same shape: cookies at /api/mstrServices/library/cookies, auth modes at /library/auth, general settings at /library/settings.

```text
PUT /api/mstrServices/library/cookies { "sameSite": "...", "httpOnly": <bool>, "secure": <bool>, "partitioned": <bool> }
GET /api/mstrServices/library/cookies
```

Evidence: `tests/wdio/api/updateCookiesSettings.js`, `getCookiesSettings.js`, `updateAuthMode.js`, `getLibrarySettings.js`. Iframe embedding across sites usually needs both an allowed origin here and cookies set to `SameSite=None; Secure` (and `partitioned` for CHIPS). Change both before you test a cross-origin embed.
