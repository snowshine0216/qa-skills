**Purpose:** Create / read / edit / delete a Library custom application over REST: routes, success codes, the full-replace PUT, and a generic patch recipe that works for settings added in later releases.
**Related:** [README.md](README.md), [release-templates.md](release-templates.md), [../api-patterns.md](../api-patterns.md), [../../webstation/application-editor.md](../../webstation/application-editor.md)

Auth (`POST api/auth/login` → `X-MSTR-AuthToken` + session cookie) is in
[../api-patterns.md § Auth](../api-patterns.md). Every call below sends
`X-MSTR-AuthToken: $TOKEN`, the cookie jar, and `Content-Type: application/json`.
`$LIB` is `https://<host>/MicroStrategyLibrary/` (trailing slash).

## Route summary

| op | call | success |
|---|---|---|
| create | `POST api/v2/applications` (body = full application JSON) | `204`, new id = last segment of the `Location` header |
| list | `GET api/v2/applications` | `200`, `{ applications: [...] }` |
| read one | `GET api/v2/applications/{id}?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL` | `200`, full object |
| edit | `PUT api/v2/applications/{id}?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL` (body = full object) | `204` |
| delete | `DELETE api/objects/{id}?type=78` | `204` |

## Create returns 204 with no body: the id is only in `Location`

```bash
BODY=$(compose_app "$TEMPLATES" v5 | jq --arg n "auto_myApp_$RANDOM" '.name = $n')   # see release-templates.md
curl -s -D hdr.txt -o /dev/null -w '%{http_code}\n' -b cookies.txt \
  -H "X-MSTR-AuthToken: $TOKEN" -H 'Content-Type: application/json' \
  -X POST "${LIB}api/v2/applications" -d "$BODY"            # => 204
APP_ID=$(awk -F/ 'tolower($0) ~ /^location:/ {print $NF}' hdr.txt | tr -d '\r')
```

Retry only on a timeout or 5xx (the WDIO helper retries 3× with a 2 s gap). A 4xx means the body is
wrong, and a retry won't fix it.

## Edit is a full replace: always GET, merge, then PUT the whole object

`PUT` replaces the application. A partial body silently resets every omitted setting. Keep both
`outputFlag` params on GET and PUT (see [../api-patterns.md](../api-patterns.md): omitting one drops
locale or ACL state), and re-GET before every PUT (a stale `objectVersion` returns a 500).

A **patch file** keeps edits generic. Any setting, including ones added in a future release, is
just another key in the patch, so nothing needs a dedicated parameter:

```bash
Q='outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL'
curl -s -b cookies.txt -H "X-MSTR-AuthToken: $TOKEN" "${LIB}api/v2/applications/$APP_ID?$Q" > current.json
# patch.json: only the keys you change, e.g.
#   { "systemStatus": { "enabled": true },
#     "homeScreen": { "homeLibrary": { "customizedItems": { "web_account_panel_user_name": false } } } }
jq -s '.[0] * .[1]' current.json patch.json > next.json      # objects merge deeply; arrays/scalars replace
curl -s -o /dev/null -w '%{http_code}\n' -b cookies.txt -H "X-MSTR-AuthToken: $TOKEN" \
  -H 'Content-Type: application/json' -X PUT "${LIB}api/v2/applications/$APP_ID?$Q" -d @next.json   # => 204
```

Merge semantics matter for list-valued settings (`icons`, `sidebars`, `applicationNuggets`,
`authModes.availableModes`, `contentBundleIds`). The patch value **replaces** the whole list, so
always send the complete list you want.

## Do not reset settings the edit isn't about

The WDIO `editCustomApp` helper sets `applicationNuggets = nugget` with `nugget = []` as the
default, so **every** edit made through it (e.g. only `visualizationSettings`) wipes the app's nuggets.
With the patch recipe above, leave a key out of `patch.json` unless the edit is about that key.

## Delete goes through the objects API, type 78

```bash
curl -s -o /dev/null -w '%{http_code}\n' -b cookies.txt -H "X-MSTR-AuthToken: $TOKEN" \
  -X DELETE "${LIB}api/objects/$APP_ID?type=78"                                    # => 204
```

Clean up by prefix (names carry a random suffix):

```bash
curl -s -b cookies.txt -H "X-MSTR-AuthToken: $TOKEN" "${LIB}api/v2/applications" \
  | jq -r '.applications[] | select(.name | startswith("auto_myApp_")) | .id' \
  | while read -r id; do curl -s -o /dev/null -b cookies.txt -H "X-MSTR-AuthToken: $TOKEN" \
      -X DELETE "${LIB}api/objects/$id?type=78"; done
```

## Settings outside the release templates

| setting | where it comes from | edit with |
|---|---|---|
| `authModes` `{ availableModes, defaultMode, oidcRegistrationIds?, samlRegistrationIds? }` | bot-specific bodies only | patch `{ "authModes": { ... } }` |
| `environments` `{ current, other }` | bot-specific bodies only | patch |
| `visualizationSettings` (BCIN-1140) | not in any template yet; absent means every key is `true` | patch, e.g. `{ "visualizationSettings": { "sort": false } }` |
| `systemStatus` schedule trio | see [../api-patterns.md](../api-patterns.md) | patch |

Evidence: web-dossier `tests/wdio/api/customApp/{createCustomApp,editCustomApp,editCustomappAuthMode,deleteCustomApp,deleteCustomAppByNames,getCustomApps}.js` on m2021 (2026-11-17). These run in CI with exactly these status-code checks.
