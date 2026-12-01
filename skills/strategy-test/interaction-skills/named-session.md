**Purpose:** Use a single `playwright-cli` named session for a whole qa-browser-test run — first unit launches the browser, every later unit reuses it.
**Related:** [../SKILL.md](../SKILL.md), [./login.md](./login.md), [./session-handling.md](./session-handling.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.
## A mistyped/unknown playwright-cli verb whose output is redirected (>/dev/null 2>&1) manufactures a FALSE absent-control verdict: the gesture never fires, so the menu never opens, so every selector probe legitimately returns false. The correct right-click verb is `click <target> right` — there is no `rightclick` command.

```text
# WRONG — swallows 'Unknown command' (exit 1) and looks exactly like an absent control
playwright-cli rightclick '.ag-header-cell[col-id="central1cost210"]' >/dev/null 2>&1

# ALSO WRONG — the button is a positional argument; `--button right` prints usage and does nothing
playwright-cli click '.ag-header-cell[col-id="central1cost210"]' --button right

# RIGHT — real verb, and never hide stderr on a gesture you are about to assert on
playwright-cli click '.ag-header-cell[col-id="central1cost210"]' right 2>&1 | tail -3

# ALWAYS establish a positive control before recording UI_CONTROL_ABSENT:
# prove the SAME gesture opens the menu on a known-good target first.
playwright-cli --raw eval '() => ({ menuOpen: !!document.querySelector(".mstrmojo-xtab-menu") })'
```

Evidence: an earlier run scenario-13. `playwright-cli rightclick <sel>` is not a real verb; run bare it prints 'Unknown command: rightclick' to stderr and exits 1. Invoked as `playwright-cli rightclick <sel> >/dev/null 2>&1` it is indistinguishable from a successful gesture, and the follow-up probe returned {menuOpen:false, advSortPresent:false} — i.e. the exact DOM signature of an absent control. Re-running as `playwright-cli click <sel> right` opened .mstrmojo-xtab-menu with 21 items including 'Advanced Sort ...'. playwright-cli 0.1.8 (2026-11-19): `click <ref> --button right` printed the usage block and clicked nothing.
## Two bootstrap traps. (1) `playwright-cli open --no-headless` is NOT a valid flag (the verb is `--headed`); the invalid flag prints `Unknown option` and the usage block to stdout, opens NOTHING, and **exits 0**, so the very next call fails with 'The browser <name> is not open' and points diagnosis at the session name instead of the flag. (2) labs.microstrategy.com hosts serve a self-signed cert, so the first goto dies with net::ERR_CERT_AUTHORITY_INVALID - there is no CLI flag for this. Fix it at open time with a --config JSON setting browser.contextOptions.ignoreHTTPSErrors. In that config, do NOT set browserName:'chromium' (not installed -> 'Browser "chromium" is not installed'); pin the Chrome channel via launchOptions.channel='chrome' instead. Config applies at open only, so the session must be re-opened, not re-configured. `--config` defaults to `.playwright/cli.config.json` (note `.playwright/`, not the `.playwright-cli/` log folder) in the cwd of the process that runs `open`, so a file there covers every bare `open`, including generated prompts that pass no `--config`. Keep that file gitignored: disabling certificate checks for every run is an operator choice, not a skill default.

```text
cat > "$SCRATCH/pw-cli.config.json" <<'JSON'
{
  "browser": {
    "contextOptions": { "ignoreHTTPSErrors": true, "viewport": { "width": 1680, "height": 1050 } },
    "launchOptions": { "channel": "chrome", "args": ["--ignore-certificate-errors"] }
  }
}
JSON

# --headed (NOT --no-headless); --config only takes effect on open
playwright-cli -s="$QA_BROWSER_PW_SESSION" --config="$SCRATCH/pw-cli.config.json" open --headed
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
```

Evidence: an earlier run Stage-5 bootstrap on tec-l-1265449 (labs.microstrategy.com self-signed cert), playwright-cli v1.60.0-alpha
## qa-browser-test can inject a QA_BROWSER_PW_SESSION built from the full run id ('qa-<ISO-compact>-<hash>', 28 chars), which blows the macOS sun_path cap and makes the documented bootstrap unrunnable: `playwright-cli -s="$QA_BROWSER_PW_SESSION" open` exits with an unhandled 'Error: listen EINVAL: invalid argument .../cli/<16hex>-<name>.sock' Node stack trace and registers nothing, so the follow-up probe reports 'The browser <name> is not open, please run open first'. In this run a SHORT-named session for the same feature ('qa-an earlier run', 12 chars) was already open and healthy against the same host, so the recovery was to bind to that instead of opening a second browser. Budget-check the name before opening and prefer the feature-key form over the run-id form.

```text
# Budget-check FIRST - the failure mode is a Node stack trace, not a session error.
NAME="$QA_BROWSER_PW_SESSION"
LEN=$(echo -n "${TMPDIR}pw-1036b886/cli/d6836f3cff367521-${NAME}.sock" | wc -c)
if [ "$LEN" -gt 104 ]; then
  echo "session name '$NAME' (${#NAME} chars) -> ${LEN}-char socket path, over the 104 cap"
  # Look for a healthy short-named sibling session for the same feature before opening anything:
  playwright-cli list | grep -E '^- qa-'
  playwright-cli -s=qa-an earlier run --raw eval '() => location.href'   # prove the socket really bound
fi

# Observed verbatim on the over-cap name:
#   Error: listen EINVAL: invalid argument /var/folders/.../cli/d6836f3cff367521-qa-20260728T100433Z-e4466533.sock
#   ... then: The browser 'qa-20260728T100433Z-e4466533' is not open, please run open first
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable; injected QA_BROWSER_PW_SESSION='qa-20260728T100433Z-e4466533' (28 chars) -> 115-char socket path
## Two compounding session traps in a lane-parallel qa-browser-test run. (1) The documented bootstrap guard `playwright-cli list | grep -qw "$QA_BROWSER_PW_SESSION"` gives a FALSE POSITIVE when per-lane sessions exist: '-' is not a word character, so grep -w matches 'qa-an earlier run' inside 'qa-an earlier run-w1' and the guard skips the open, after which every command against the bare name fails with 'is not open'. Anchor the match instead. (2) Lanes do NOT share the credential-slot user - read lane_auth.json before assuming whose data you are looking at, because subscriptions, bookmarks and personal views are per-user: a fixture created under the slot user (mstr1) is INVISIBLE from every lane, and the lane's own grid looks like the fixture silently vanished.

```text
HISTORICAL ANTI-PATTERN — DO NOT EXECUTE

BAD: playwright-cli list 2>/dev/null | grep <session> || playwright-cli open
     (a list failure is misclassified as an absent session)
BAD: playwright-cli --raw eval '() => 1' || echo 'name registered but unusable'
     (a dead socket is converted into a successful shell step)

# (2) resolve WHO the lane is before hunting for a missing per-user row
cat "$RUN_DIR/lane_auth.json"   # -> [{lane:1, session:'qa-...-w1', user:'ai-admin-1'}, ...]
playwright-cli click '[data-feature-id="navbar-account"]'; sleep 4
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-DropdownMenu-main")].filter(e=>e.offsetParent).map(e=>e.innerText.split("\n")[1])'
# => ['ai-admin-1']   <-- not the slot user; per-user objects will differ
```

Evidence: run 20260728T100433Z-e4466533, unit campaign_303cec68:master. QA_BROWSER_PW_SESSION was injected as 'qa-an earlier run' but `playwright-cli -s=qa-an earlier run --raw eval` answered "The browser 'qa-an earlier run' is not open, please run open first", while `playwright-cli list` showed qa-an earlier run-w1..w5 all status:open. The run's lane_auth.json confirmed the five lanes authenticate as ai-admin-1..ai-admin-5, NOT the mstr1 named in the unit's credential slot.
## Never attach `page.on` listeners via `playwright-cli --raw run-code`. The next `goto` or click closes the named session. Read C3 via CLI-owned `playwright-cli console` / `network`.

```text
playwright-cli -s="$SESSION" --config=<run>/context/playwright.config.json open https://<host>/MicroStrategyLibrary
playwright-cli console
playwright-cli network
```

playwright-cli 0.1.8 lists both under DevTools (`console [min-level]`, `network` = all requests since page load). Neither has a `--clear`: track a timestamp high-water mark and read only entries after it.

Evidence: `run-code` attaching `page.on(console|pageerror|requestfinished|requestfailed)` then either `goto` Library or `click [data-feature-id=navbar-search-input]` closed the session (`SocketConnectionClient Session closed`; `list` no longer showed the name). Open with the URL as the `open` argument and no `run-code` listeners survived. Clicks after listeners are not safer than `goto`.
## Exporting TMPDIR to the long qa-browser-test scratch path makes playwright-cli open fail with macOS sun_path EINVAL; helper files can still use absolute scratch paths.

```text
unset TMPDIR
playwright-cli -s="$SESSION" --config=<run>/context/playwright.config.json open
# write helpers to the scratch dir via absolute paths, not TMPDIR
```

Evidence: After qa-an earlier run closed, export TMPDIR=<run>/scenarios/scenario-01/attempts/1/scratch then playwright-cli -s=qa-an earlier run open failed with listen EINVAL on .../scratch/pw-1036b886/browser/browser@a953cc.sock. Unsetting TMPDIR and reopening with the run playwright.config.json succeeded.
## Delaying filter/saveAs via playwright-cli run-code page.route then clicking Save closes the named session, same family as page.on listeners.

```text
Do not page.route filter/saveAs to hold a Saving spinner. Re-open: playwright-cli -s=qa-an earlier run-w1 --config=<run>/context/playwright.config.json open; one login only.
```

Evidence: playwright-cli run-code page.route delaying **/api/model/reports/**/filter/saveAs* by 12s returned {routed:true}. The next playwright-cli click of .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton then closed named session qa-an earlier run-w1 (Error: Session closed; list no longer showed the lane). Re-open + one login restored Library home.
## Observing filter/saveAs via an in-page window.fetch wrapper does not close the named playwright-cli session; page.route delay of the same URL does.

```text
window.fetch = async (...args) => { const res = await origFetch(...args); if (/filter/saveAs/i.test(url)) window.__qaSaveAs.push({url, status: res.status}); return res; }
```

Evidence: On qa-an earlier run-w3, eval wrapping window.fetch to record filter/saveAs and /instances URLs survived the subsequent playwright-cli click of .mstrmojo-SaveAsEditor .okButton. Named session stayed open. Contrast: page.route delay of filter/saveAs then the same click closed the named session.
## Closing leftover unit tabs with playwright-cli tab-close can tear down an in-memory named session; do not tab-close the last live tab.

```text
# leave the unit tab open, or tab-select 0 and do NOT tab-close the last remaining tab of an in-memory session
# if list drops the name: playwright-cli -s=qa-an earlier run-w3 --config=<run>/context/playwright.config.json open; one lane-user login only
```

Evidence: After the scenario passed, playwright-cli tab-close 2 (filter editor) then tab-close 1 (report /edit) left tab 0 Library home. The next tab-select 0 / eval failed with The browser qa-an earlier run-w3 is not open. playwright-cli list no longer showed w3 (in-memory profile). Re-open with run playwright.config.json landed on /auth/ui/loginPage; one login as lane user ai-admin-3 restored /app search+account.
## Bootstrap (every unit)

The orchestrator injects `QA_BROWSER_PW_SESSION=qa-<run-id>` into your env. Run this once at the start of your unit:

```bash
: "${QA_BROWSER_PW_SESSION:?set QA_BROWSER_PW_SESSION}"; SESSION="$QA_BROWSER_PW_SESSION"
SESSION_LIST="$(playwright-cli list 2>/dev/null)" || {
  echo "playwright-cli list failed; do not launch a replacement session" >&2
  exit 3
}
if ! printf '%s\n' "$SESSION_LIST" \
  | awk -v wanted="$SESSION" '/^[[:space:]]*-[[:space:]]+/ { name=$0; sub(/^[[:space:]]*-[[:space:]]+/, "", name); sub(/:.*/, "", name); if (name == wanted) found=1 } END { exit(found ? 0 : 1) }'; then
  playwright-cli -s="$SESSION" open
fi
playwright-cli -s="$SESSION" --raw eval '() => 1' >/dev/null 2>&1 || {
  echo "socket probe failed; do not continue" >&2
  exit 3
}
export PLAYWRIGHT_CLI_SESSION="$SESSION"
```

After step 2 every bare `playwright-cli <cmd>` targets the shared browser. No CDP attach, no Chrome remote-debugging port.

## Session-name length ceiling (macOS) — a silent half-failure

**Keep the session name ≤ 17 characters on macOS.** A longer name does not fail loudly: the browser
process launches and registers in `playwright-cli list` with `status: open`, but its control socket never
binds, so **every subsequent command against that lane errors** and each retry leaks another orphan browser
that `list` keeps reporting as healthy.

The cause is the platform's `sun_path` cap of 104 chars. The socket path is
`$TMPDIR/pw-<id>/cli/<16-hex>-<session-name>.sock`, which leaves ~17 chars for the name.
Observed: `qa-BCIN-8337-recon` (18 chars) → 105-char path → `listen EINVAL`; `qa-BCIN-8337-rc` works.

```bash
# Budget-check a lane name BEFORE opening.
NAME=qa-BCIN-8337-rc
PATH_LEN=$(echo -n "${TMPDIR}pw-1036b886/cli/d6836f3cff367521-${NAME}.sock" | wc -c)
[ "$PATH_LEN" -gt 104 ] && { echo "lane name too long ($PATH_LEN > 104)"; exit 1; }
playwright-cli -s="$NAME" open
# `list` reporting status:open is NOT proof the socket bound — verify with a real command:
playwright-cli -s="$NAME" --raw eval '() => 1' >/dev/null 2>&1 || echo "lane registered but unusable"
```

Clean up orphans **by name** (`playwright-cli -s=<name> close`), never with `kill-all`/`close-all` while
sibling lanes are live.

**qa-browser-test now ENFORCES this budget rather than only declaring it.** `sessionName.mjs` exports
`assertSessionNameFits`, called at the two places that open a session — `buildSessionBootstrapBlock`
(the `open` rendered into every Stage 5 / Stage 6 unit prompt) and `buildAuthPlan` (every lane
`ensureLanesAuthed` is about to open and log in). Both refuse **before** a browser exists, so an
over-budget run dir fails at prompt-build / lane-plan time with a named message instead of half-failing
in a unit's shell. The name is **refused, never truncated**: it is matched byte-for-byte by the prompt
literal, the manifest env, `run.json.pw_session_name`, the scratch-GC prefix and the liveness grep, and
a truncation would have to stay unique across lanes *and* concurrent features on 11 characters. The
budget a caller can act on is `MAX_SESSION_FEATURE_LENGTH` (11): the run dir's feature segment, after
`qa-` and a `-w<k>` lane suffix are paid for. Note a base name that fits is not enough —
`qa-lane-probe-run` is exactly 17 and every one of its lanes is 20.

The pure derivers (`deriveSessionName`, `deriveLaneSessionName`) deliberately do **not** check: they are
path helpers whose results often never reach a browser, and guarding them turns 340 unrelated tests red.

## When the session is missing

- **First unit of the run:** `playwright-cli list` returns no match → `open` is executed. The unit then runs the login flow per [login.md](./login.md).
- **Browser crashed mid-run:** `open` runs again. The unit must re-log-in before continuing (`grep`-detect login form, then call the credential flow).

## When the session is logged out

The browser is alive but the session token expired (30-min idle — see [session-handling.md](./session-handling.md)). Re-run the login flow; do NOT close or re-open the session.

## Cleanup

The orchestrator closes the base session `qa-<feature>` and any open lane sessions `qa-<feature>-w1..wN` by name after Stage 9 (`playwright-cli -s=<name> close` for each). Do not `close-all` while sibling features are live. `kill-all` is last-resort for zombies only, never while other features are live. If a run is interrupted, close those owned names first; the next run may reuse a leftover session (idempotent).

Standalone (non-qa-browser-test) runs have no orchestrator: the agent that opened `-s=<name>` must close that name when the workflow ends.

## Do not

- Do not call `playwright-cli attach --cdp=…`. CDP-attach is retired for qa-browser-test runs.
- Do not override `PLAYWRIGHT_CLI_SESSION` mid-unit.
- Do not call `playwright-cli close` (without `-s=…`) — that closes the default session, not the shared one.
