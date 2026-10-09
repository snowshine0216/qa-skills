# Deploy timestamp probe (unauthenticated)

**Purpose:** Date a Library web app's last deployment without SSH or login — read the cache-buster on the login page's static assets.
**Related:** [./login.md](./login.md), [./session-handling.md](./session-handling.md)

## Library login-page asset URLs carry `?v=<epoch-ms>` = web app deploy time

`curl` the login page and read the `?v=` query param on script/link tags: the value is epoch milliseconds of the web app build/deploy (files rewritten at deploy). Compare against a Jira fix-merge date to decide whether a pod is running a post-fix build when cluster SSH is unavailable. Pair with the unauthenticated `/MicroStrategyLibrary/api/status` (`upSince`) which dates the last iServer restart — together they answer "was this pod redeployed after fix X?"

```bash
curl -sk -L --fail --max-time 20 "https://<host>/MicroStrategyLibrary/" -o /tmp/lib.html
grep -oE '\?v=[0-9]{13}' /tmp/lib.html | head -1        # e.g. ?v=1790635505800
python3 -c "import datetime;print(datetime.datetime.utcfromtimestamp(1790635505800/1000))"

curl -sk --fail --max-time 20 "https://<host>/MicroStrategyLibrary/api/status"   # {"upSince":<epoch-ms>,...}
```

Evidence: BCFR-6318 (2026-09-29) — tec-l-1183620 assets `?v=1790635505800` → 2026-09-29 00:45 UTC deploy; `upSince` 00:55 UTC; both postdate the Sep 24 fix merge. The UI exposes no build number (no About entry in the account menu; `/api/*` version endpoints 401/404; Workstation app not deployed on MCP).
