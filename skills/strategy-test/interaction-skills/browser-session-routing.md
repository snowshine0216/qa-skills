# Browser session routing and recovery

Read this before opening or recovering a browser. It chooses the driver and the
recovery path; the linked topic files own the detailed commands.

## Choose one driver

| Need | Driver | Session rule |
|---|---|---|
| Existing login from the user's visible Chrome profile | A connected Chrome/browser tool, when the runtime provides one | Reuse that browser and open a new tab |
| Repeatable QA execution, named lanes, or `qa-browser-test` | `playwright-cli` | Use the run's named, isolated session |
| Short scripted navigation with accessibility refs | `agent-browser` | Use its own CDP daemon; do not mix it into a `qa-browser-test` run |

Authentication belongs to a browser profile, not to the machine. Never assume
that another driver or another named session shares cookies.

## Reuse before launch

For `playwright-cli`, list sessions and require an exact session-name match.
Substring or `grep -w` matching can mistake `<name>-w1` for `<name>`.

```bash
SESSION="${QA_BROWSER_PW_SESSION:?set QA_BROWSER_PW_SESSION}"
SESSION_LIST="$(playwright-cli list 2>/dev/null)" || {
  echo "playwright-cli list failed; do not launch a replacement session" >&2
  exit 3
}
if printf '%s\n' "$SESSION_LIST" \
  | awk -v wanted="$SESSION" '/^[[:space:]]*-[[:space:]]+/ { name=$0; sub(/^[[:space:]]*-[[:space:]]+/, "", name); sub(/:.*/, "", name); if (name == wanted) found=1 } END { exit(found ? 0 : 1) }'; then
  :
else
  playwright-cli -s="$SESSION" open
fi
playwright-cli -s="$SESSION" --raw eval '() => 1' >/dev/null 2>&1 || {
  echo "socket probe failed; do not continue" >&2
  exit 3
}
export PLAYWRIGHT_CLI_SESSION="$SESSION"
```

The `eval` probe proves the control socket works. A window being hidden or
closed is not by itself proof that the named session crashed.

## Diagnose “browser is not open”

Work through these causes before relaunching:

1. **The session never opened.** `--no-headless` is not a command option; use
   `--headed`.
2. **The macOS socket path is too long.** Prefer a short feature-key name such
   as `qa-BCIN-2681`; follow
   [named-session.md](named-session.md) for the measured name budget.
3. **The first navigation rejected the lab certificate.** Open the session
   with a config containing `ignoreHTTPSErrors: true`, Chrome channel, and
   `--ignore-certificate-errors`. Configuration applies when opening, not to an
   already-running session.
4. **The session is alive but authentication expired.** Follow
   [session-handling.md](session-handling.md) and re-authenticate through the
   UI. Do not classify an idle login bounce as a product failure.

Use a persistent profile when a headed session must retain its test login
across recovery. Do not attach through a retired CDP/debug-port path.

For a standalone named session, make persistence explicit at launch:

```bash
playwright-cli -s="$SESSION" open --persistent
# Or isolate a deliberate profile location:
playwright-cli -s="$SESSION" open --profile=/absolute/path/to/profile
```

Reuse the same option and profile on recovery. In `qa-browser-test`, do not
replace the orchestrator's lane launch command; its manifest and lane rules
remain authoritative.

## Recovery order

1. Run `playwright-cli list` and the exact-session `eval` probe.
2. If the session is controllable, reuse it. If logged out, follow
   [login.md](login.md) once; never loop against the account lockout budget.
3. If the session is absent or its socket is dead, close that exact session,
   verify it is gone, and reopen the same short name with the same `--persistent`
   or `--profile` choice.
4. Resume the interrupted run. Do not restart completed scenarios.
5. Reserve `close-all` or `kill-all` for stale processes between runs.
   In-flight recovery closes only the affected session or lane.

For `qa-browser-test`, the orchestrator's session name and lane recovery are
authoritative. Do not substitute a personal Chrome session for a test lane.

## Shared pool accounts and fixtures

The lane slots `QA_LANE_N` are the same users as `QA_LIBRARY_AI_ADMIN_N` (ai-admin-1..5). When a qa-test-run is live on the env, a verify run on those accounts shares their per-user state: it saw the other run's language preference (ai-admin-4 loaded German, the preference is per user, see [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md)), and its own named browser closed twice in 15 minutes. Before starting:

1. List sessions; lane sessions (`*-l<N>-*`, `*-w<N>`) mean those accounts are busy. Pick another account or wait.
2. Record `html lang` right after login; a non-English value on a pool account was set outside your run.
3. Re-check `alive` before every step, not only at bootstrap.
4. Shared lab fixtures can be edited by other sessions. Before trusting a baseline report, check its `dateModified` and `primaryLocale` from the report `GET /api/model/reports/<id>` response the editor load already makes (`playwright-cli network`), not with a fetch of your own.

```bash
playwright-cli list 2>&1 | grep -E '^- '                         # other runs' lane sessions => accounts in use
alive(){ playwright-cli --raw eval '() => 1' 2>/dev/null | grep -q '^1$'; }
playwright-cli --raw eval '() => document.documentElement.lang'  # after login; record it in the run evidence
```

Evidence: verify session rtt1119 beside the BCVE-11350 qa-test-run lanes, tec-l-1183620 (2026-11-19/21).

## Credential boundary

Credentials come from `QA_<ROLE>_<SLOT>_{URL,USER,PASS}` variables described
in [login.md](login.md). Prompts may carry the path of the gitignored
environment file to source, never a password value. Missing variables stop the
run; they are not a reason to ask for a password in chat.
