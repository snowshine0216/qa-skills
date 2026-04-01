---
name: phase3-alt-api-setup
description: curl commands for Phase 3-alt API setup — auth token, setTemplate, createCustomApp, cleanup
type: reference
---

# Phase 3-alt — API Setup via curl

Use when `beforeAll` calls `createCustomApp`, `setTemplate`, or similar heavy API
helpers. Replicate them directly with curl instead of running the browser test.

## Step 1: Get auth token (with cookie capture)

```bash
TOKEN=$(curl -s -D - -X POST "{baseUrl}api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"{mstrUser}","password":"{password}","loginMode":1}' \
  -c /tmp/mstr_cookies.txt 2>/dev/null \
  | grep -i 'x-mstr-authtoken:' | awk '{print $2}' | tr -d '\r')
```

Always use `-c /tmp/mstr_cookies.txt` to write cookies and `-b /tmp/mstr_cookies.txt`
on all subsequent calls — the server requires both the token **and** the session cookie.

## Step 2: setTemplate (type=55 for dossier)

```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X PUT "{baseUrl}api/objects/{dossierId}?type=55" \
  -H "Content-Type: application/json" \
  -H "X-MSTR-AuthToken: $TOKEN" \
  -H "X-MSTR-ProjectID: {projectId}" \
  -d '{"template":true}' -o /dev/null -w "HTTP: %{http_code}\n"
```

## Step 3: createCustomApp

```bash
node --input-type=module << 'EOF'
import * as consts from './constants/customApp/info.js';
import fs from 'fs';
fs.writeFileSync('/tmp/customapp_body.json', JSON.stringify(consts.disableContentCreator));
EOF

APP_ID=$(curl -s -b /tmp/mstr_cookies.txt -D - \
  -X POST "{baseUrl}api/v2/applications" \
  -H "Content-Type: application/json" \
  -H "X-MSTR-AuthToken: $TOKEN" \
  -d @/tmp/customapp_body.json 2>/dev/null \
  | grep -i '^location:' | awk -F'/' '{print $NF}' | tr -d '\r')
echo "App ID: $APP_ID"
```

Note the APP_ID — needed for navigation and cleanup.

## Step 4: Navigate the browser to the custom app

```
{baseUrl}app/{APP_ID}
```

## Step 5: Cleanup

```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X DELETE "{baseUrl}api/v2/applications/{APP_ID}" \
  -H "X-MSTR-AuthToken: $TOKEN" -o /dev/null -w "HTTP: %{http_code}\n"
rm -f /tmp/mstr_cookies.txt
```

If cleanup is not run immediately, output prominently:
`MANUAL CLEANUP NEEDED: DELETE {baseUrl}api/v2/applications/{APP_ID}`
