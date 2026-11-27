**Purpose:** Setup kit for BCIN-1140 application visualization settings — a Postman collection that creates or resets the six fixture applications (AllOn, AllOff, MixA, MixB, ParentFallback, Legacy2412) and verifies each read-back. People import it into Postman; agents run it with newman and read the exported application IDs.

**Related:** [../visualization-settings-api.md](../visualization-settings-api.md), [../../api-patterns.md](../../api-patterns.md), [../../../webstation/application-url-pattern.md](../../../webstation/application-url-pattern.md)

## Agents: run folders 0–3 with newman and export the environment; the exported `appId_<name>` / `appUrl_<name>` values are the fixture IDs to put in the run's fixture notes.

```bash
set -a; . /Users/xuyin/Documents/Repository/qa-skills/.env; set +a      # never print the values
umask 077; SP=<your scratch dir>
node -e 'const fs=require("fs");const e=JSON.parse(fs.readFileSync(process.argv[1]));
  e.values.find(v=>v.key==="username").value=process.env.QA_LIBRARY_DEFAULT_USER;
  e.values.find(v=>v.key==="password").value=process.env.QA_LIBRARY_DEFAULT_PASS;
  fs.writeFileSync(process.argv[2],JSON.stringify(e))' tec-l-1183620.postman_environment.json "$SP/env.json"
HTTPS_PROXY=http://10.27.7.110:8080 npx -y newman@6.2.1 run BCIN-1140-visualization-settings.postman_collection.json \
  -e "$SP/env.json" --export-environment "$SP/env-out.json"
node -e 'const e=require(process.argv[1]);e.values.filter(v=>/^app(Id|Url)_/.test(v.key)).forEach(v=>console.log(v.key,v.value))' "$SP/env-out.json"
rm -f "$SP/env.json" "$SP/env-out.json"                                  # both hold the password
```

Evidence: verified 2026-11-07 against tec-l-1183620 (Library 26.12 build): 33 requests, 87 assertions, 0 failures for the reset path; the create path was verified separately on a throw-away name (POST 204, read-back matched, DELETE 204). Run 20261107-1616 of `output/qa-test-run/BCIN-1140-authoring/`.

## People: import both files, select "tec-l-1183620 (BCIN-1140)", set `password`, run the collection in order.

| Folder | Changes data? | Purpose |
|---|---|---|
| 0 Log in | no | session cookie + `authToken` (Library needs both) |
| 1 Read (safe) | no | list applications |
| 2 Ensure fixtures | yes, `APP_BCIN1140_*` only | per fixture: POST a copy of the default application if the name is new, else GET-modify-PUT with a fresh `objectVersion` |
| 3 Verify fixtures (safe) | no | find each fixture, store `appId_<name>` / `appUrl_<name>`, assert every expected key |
| 4 Session end | no | log out |

Open a fixture in Library with `{{appUrl_<name>}}`; open a dashboard inside it with `<appUrl>/<projectId>/<dashboardId>` (Tutorial project `B7CA92F04B9FAE8D941C3E9B7E0CD754`).

## tec-l-1183620 is reachable only through HTTP proxy 10.27.7.110:8080; without it every call times out and the host looks powered off.

Evidence: 2026-11-07 direct connects to 10.23.39.175 timed out on 443 and 22 and ping lost 100% while `GET /api/status` through the proxy returned 200 with upTime 5h52m. newman honours `HTTPS_PROXY`; Node `fetch` needs `NODE_USE_ENV_PROXY=1`; playwright-cli needs `launchOptions.proxy.server` in its `--config`.

## The collection is generated, not hand-edited: change the fixture definitions in the run harness `profiles.mjs` and regenerate, so the script harness and the kit cannot drift.

Evidence: generated from `output/qa-test-run/BCIN-1140-authoring/runs/20261107-1616/harness/profiles.mjs` (primary checkout, gitignored data root); the same module drives `harness/setup-fixtures.mjs`, the Node CLI that does the same setup with per-call capture (`capture/requests.jsonl`).
