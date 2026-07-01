Verdict: PASS

Subagent: sonnet
Source: live re-run dispatch on 2026-07-01, executed directly against the checked-out `claude/fix-tracker-001` branch after the fix round addressing prior review findings (archived-array wiring, cron plist path fix, dashboard HTML-escaping + "Recently shipped" strip, `/api/fix` query-string stripping).

Entry points exercised:
- `bash skills/fix-tracker/scripts/run.sh --help`
- `QA_SKILLS_REPO_ROOT=<mktemp -d> node skills/fix-tracker/scripts/cli.mjs list`
- `QA_SKILLS_REPO_ROOT=$TMPROOT node skills/fix-tracker/scripts/cli.mjs sweep` (same temp root reused for snapshot.json inspection)
- `add` validation: path-traversal URL reject, valid PR URL accept, `list` confirmation (all against `$TMPROOT`)
- `serve` on a fresh `$TMPROOT2`, port 8799: `GET /`, `GET /api/snapshot`, `GET /api/fix/nonexistent?x=1`, then clean shutdown + `lsof` port check
- `bash skills/fix-tracker/scripts/fixtracker-cron.sh launchd-plist` — path integrity check on `run.sh` + sibling `cli.mjs`
- `npx vitest run skills/fix-tracker` and `npx bats tests/bash/fixtracker-cron.bats`

Observed behavior:

- **CLI help lists all 6 verbs** — `bash skills/fix-tracker/scripts/run.sh --help` output:
  ```
  sweep                       one collection pass -> snapshot.json
  serve                       thin viewer (GET / , /api/snapshot , /api/fix/:key)
  add <JIRA-KEY | PR-URL>     enqueue a tracked fix
  remove <state-key>          drop a tracked fix
  list                        print the registry
  resolve <state-key>         print one fix JSON (no server)
  ```
  Exit 0.

- **`list` on fresh registry** — `{"entries": []}`, `EXIT:0`.

- **`sweep` on fresh registry** — stdout `swept 0 fix(es) at 2026-07-01T08:37:01.183Z`, `EXIT:0`.

- **`archived` key present in snapshot.json (item a)** — read `$TMPROOT/output/fix-tracker/snapshot.json`:
  ```
  {
    "generated_at": "2026-07-01T08:37:01.183Z",
    "fixes": [],
    "archived": []
  }
  ```
  Validated as parseable JSON via `python3 -m json.tool` (`VALID_JSON`) and via Node `JSON.parse` (`has fixes key: true true`, `has archived key: true true`, `keys: [ 'generated_at', 'fixes', 'archived' ]`). This is the critical regression check for item (a) — the `archived` array key now exists alongside `fixes` on every sweep, confirming build-archiving is wired into the sweep pipeline (feeds the dashboard's "Recently shipped" strip via `snap.archived`).

- **`add` path-traversal rejection** — `node cli.mjs add https://github.com/../foo/pull/1` → stderr `invalid PR url (owner/repo/number failed validation): https://github.com/../foo/pull/1`, `EXIT:1`.

- **`add` valid PR accepted** — `node cli.mjs add https://github.com/mstr-modules/react-object-browser/pull/457` → `added https://github.com/mstr-modules/react-object-browser/pull/457`, `EXIT:0`. Confirmed via `list`:
  ```
  "root_pr": { "owner": "mstr-modules", "repo": "react-object-browser", "number": 457 },
  "source": "url"
  ```

- **`serve` responds correctly** — `fix-tracker viewer listening on :8799` in server log; `lsof -i :8799` confirmed the listener before the endpoint checks.
  - `GET /` → `200 text/html; charset=utf-8`. Body contains `setInterval(refresh, REFRESH * 1000)` with `const REFRESH = Number("30")` — confirms the auto-refresh polling interval is injected and the dashboard is rendering live JS, not a static stub.
  - `GET /api/snapshot` (pre-sweep, fresh `$TMPROOT2`) → `{"generated_at":null,"fixes":[],"initializing":true}` — matches spec §9 pre-sweep contract exactly.
  - **`/api/fix/nonexistent?x=1` clean 404 (item d)** — `curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8799/api/fix/nonexistent?x=1"` → **`404`**, body `{"error":"not found"}`. No 500, no stack trace. This confirms the query-string-stripping fix in the server's `/api/fix` route matching — the `?x=1` suffix no longer breaks route lookup.
  - Server shut down via `kill <pid>`; `lsof -i :8799` afterward returned nothing (`CONFIRMED_EMPTY`) — no orphan process left on the port.

- **HTML-escaping + "Recently shipped" strip present in dashboard HTML (item c)** — grepped the served `GET /` body:
  - `<div class="strip" id="shipped"><b>Recently shipped</b><div id="shipped-body"></div></div>` — the static markup/heading for the "Recently shipped" strip is present in the HTML. This fresh temp repo has zero archived fixes (nothing has run a sweep with real fix data), so the strip's body (`shipped-body`) renders empty (`|| '<i>none</i>'` fallback in the client JS), but the container and heading are unconditionally emitted — confirming the strip is wired into the page markup, not conditionally omitted.
  - Client JS explicitly reads `const shipped = snap.archived || [];` and populates `#shipped-body` from it — directly wiring item (a)'s new `archived` array into item (c)'s UI strip.
  - `function escapeHtml(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }` is defined and used at every interpolation site in `card()` (trail, waiting, key, warDrift) — confirms HTML-escaping is applied to all dynamic/opaque string fields (Jira key, repo/version strings, waiting-on reason) before insertion into `innerHTML`, closing the injection surface flagged in prior review.

- **Cron plist path integrity (item b)** — `bash skills/fix-tracker/scripts/fixtracker-cron.sh launchd-plist` output's `ProgramArguments` array:
  ```
  <string>/bin/bash</string>
  <string>/Users/xuyin/Documents/Repository/qa-skills/skills/fix-tracker/scripts/run.sh</string>
  <string>sweep</string>
  ```
  - `test -f /Users/xuyin/Documents/Repository/qa-skills/skills/fix-tracker/scripts/run.sh && echo EXISTS` → `EXISTS`.
  - `test -f "$(dirname <path>)/cli.mjs" && echo CLI_EXISTS` → `CLI_EXISTS` (resolves to `.../skills/fix-tracker/scripts/cli.mjs`, sibling of `run.sh`).
  - This confirms the previously-broken/wrong path is now fixed: the plist points at the real in-repo `run.sh`, whose sibling `cli.mjs` also exists — the cron job will actually execute the correct script, not a stale/incorrect path.

- **Automated test corroboration** —
  - `npx vitest run skills/fix-tracker`: `Test Files 13 passed (13)`, `Tests 98 passed (98)` (paths, dashboard, topology, github, jira, discovery, model, resolve, jenkins, registry, sweep, server.smoke, cli.smoke). Note: `dashboard.test.mjs` is a new test file vs. the prior verification round (previously 12 files / 90 tests), consistent with the fix round adding dashboard escaping/strip coverage. Three expected stderr lines from intentional error-path tests in `sweep.test.mjs` (resolve failure, JQL failure, bot-probe failure) are logged-and-handled, not failures.
  - `npx bats tests/bash/fixtracker-cron.bats`: `1..4`, all `ok`:
    ```
    ok 1 launchd-plist renders a plist with the sweep interval and label
    ok 2 unknown verb exits non-zero
    ok 3 launchd-plist points --script at the in-repo run.sh with a resolvable sibling cli.mjs
    ok 4 launchd-plist default --script resolves to a directory containing cli.mjs
    ```
    Tests 3 and 4 are new vs. the prior round (previously only 2 tests) and directly assert the item (b) cron-path regression fix.

- **No side effects on `skills/fix-script-failure/`** — `git status --short skills/fix-script-failure/` was empty (clean) both immediately before and immediately after the scoped `npx vitest run skills/fix-tracker` invocation. The full-repo `git status --short` was also empty at both checkpoints. No restoration action was needed.

Failures: none
