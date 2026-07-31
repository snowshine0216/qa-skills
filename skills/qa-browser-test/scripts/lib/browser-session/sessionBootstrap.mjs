// Pure: build the "## Browser session" prompt block. Subagents run this once at
// the start of every Stage 5 / Stage 6 unit to ensure the shared playwright-cli
// session is alive. After bootstrap, bare `playwright-cli <cmd>` targets the
// shared browser via PLAYWRIGHT_CLI_SESSION.

import { SESSION_NAME_PATTERN, assertSessionNameFits } from './sessionName.mjs'

// Default canvas selector for the Library 26.07 dashboard editor.
// Rationale: `[data-feature-id^="authoring-toolbar"]` is the most stable and
// semantically clear signal that the editor canvas is loaded and ready. The
// authoring toolbar (insert, filter, layout-mode buttons) is rendered only when
// the dashboard editor is fully mounted. It is documented across multiple
// domain-skills (insert-toolbar.md, layout-modes.md, verification.md) and is the
// canonical way to probe for editor readiness from playwright-cli eval.
export const DEFAULT_CANVAS_SELECTOR = '[data-feature-id^="authoring-toolbar"]'

// The credentials every browser-driving unit needs. This module emits the
// `${VAR:?}` guards that hard-fail on them, so it owns the list; manifest builders
// declare it as `openclaw.requires_env` and manifestPreflight.mjs asserts it before
// the first dispatch.
//
// Declared BY NAME, never by value: manifests are serialized into the run dir, and a
// value here would write a plaintext secret to disk — inverting stripPasswords
// (envParser.mjs) and run.sh's mktemp/trap-scoped exports.
//
// This used to end "Subagents already receive the values through process-env inheritance."
// That is FALSE under SUBAGENT_RUNTIME=claude and was the sentence that made the old
// `Credentials: $QA_LIBRARY_DEFAULT_USER / $QA_LIBRARY_DEFAULT_PASS` prompt line look
// sound: the Agent tool takes no env, so nothing carries them and `printenv` in a unit
// prints nothing. Inheritance holds only under `copilot`, where runSubagent applies
// `openclaw.env`. The unit is told where to LOAD them from instead — credentialsSource.mjs.
export const BROWSER_UNIT_REQUIRED_ENV = Object.freeze([
  'QA_LIBRARY_DEFAULT_USER',
  'QA_LIBRARY_DEFAULT_PASS',
])

// Pure: build the Stage 6 preflight block. Run ONCE by the orchestrator before
// the first Stage 6 scenario dispatch to:
//   1. Ensure the shared session is alive.
//   2. Detect a login page and authenticate if needed.
//   3. Navigate to the dashboard editor (/edit URL).
//   4. Assert the canvas is ready — exit non-zero if not (fail fast).
//
// Parameters:
//   headless       — mirrors the run's --headless flag
//   dashboardUrl   — the full /edit URL for the target dashboard (orchestrator must supply)
//   canvasSelector — CSS selector that is present when the editor canvas is ready;
//                    defaults to DEFAULT_CANVAS_SELECTOR
export function buildSessionPreflightBlock({
  headless = true,
  dashboardUrl,
  canvasSelector = DEFAULT_CANVAS_SELECTOR,
} = {}) {
  const headedFlag = headless ? '' : ' --headed'
  const urlSnippet = dashboardUrl
    ? `"${dashboardUrl}"`
    : '"${DASHBOARD_EDIT_URL:?DASHBOARD_EDIT_URL placeholder — orchestrator must fill this before Stage 6}"'

  return `## Stage 6 preflight (run ONCE before the scenario dispatch loop)

Run this block **once** before dispatching the first Stage 6 scenario. It pays the login cost and asserts the dashboard editor is alive so all 72 scenarios start against a known-good state rather than rediscovering the same transient failures.

\`\`\`bash
# 0. Hard-fail if session name is missing.
: "\${QA_BROWSER_PW_SESSION:?QA_BROWSER_PW_SESSION must be set by the orchestrator}"

# 1. Ensure the shared session is alive (same whole-row match as the per-unit bootstrap).
if ! playwright-cli list 2>/dev/null | grep -qE "^[[:space:]]*-[[:space:]]+\${QA_BROWSER_PW_SESSION}:"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open${headedFlag}
fi
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"

# 2. Navigate to the dashboard editor URL.
playwright-cli goto ${urlSnippet}
sleep 4  # wait for the dashboard editor to mount (first paint + async hydration)

# 3. Detect a login page and authenticate if needed.
#    A login page has a username/password input visible. Perform the full login
#    flow per skills/strategy-test/interaction-skills/login.md, then re-navigate.
#    Note: \`--raw eval\` prints the JS boolean ("true"/"false") to stdout (see the
#    playwright-cli skill § "Raw output"). Empty stdout means no output, so default
#    to "false" with \${VAR:-false} — a bare \`|| echo false\` only fires on non-zero exit.
LOGIN_DETECTED=$(playwright-cli --raw eval '() => !!document.querySelector("input[type=password], input[name=password], #loginPage, [id*=loginPage]")' 2>/dev/null || echo "false")
LOGIN_DETECTED="\${LOGIN_DETECTED:-false}"
if [ "$LOGIN_DETECTED" = "true" ]; then
  : "\${QA_LIBRARY_DEFAULT_USER:?QA_LIBRARY_DEFAULT_USER must be set for preflight login}"
  : "\${QA_LIBRARY_DEFAULT_PASS:?QA_LIBRARY_DEFAULT_PASS must be set for preflight login}"
  # Username: prefer a specific name= selector, fall back to a generic type=text so
  # a multi-match generic never triggers a strict-mode throw or fills the wrong field.
  playwright-cli fill "input[name=username], input[name=login]" "$QA_LIBRARY_DEFAULT_USER" 2>/dev/null || \
    playwright-cli fill "input[type=text]" "$QA_LIBRARY_DEFAULT_USER"
  # --raw is MANDATORY: without it the CLI echoes \`fill('<the real password>')\` to stdout,
  # and a bare \`fill\` echoes it too. Enter is \`press\`; \`key\` is no command (exit 1).
  playwright-cli fill "input[type=password]" "$QA_LIBRARY_DEFAULT_PASS" --submit --raw 2>/dev/null || { \
    playwright-cli fill "input[type=password]" "$QA_LIBRARY_DEFAULT_PASS" --raw; \
    playwright-cli press "Enter"; \
  }
  sleep 3  # wait for the post-login redirect to settle
  playwright-cli goto ${urlSnippet}
  sleep 4  # wait for the dashboard editor to mount after re-navigation
fi

# 4. Assert the authoring editor canvas is present.
#    Selector: '${canvasSelector}' — documented in domain-skills/library/insert-toolbar.md
#    as the stable indicator that the dashboard editor is fully mounted and ready.
#    Same --raw eval stdout contract as step 3: default empty stdout to "false".
CANVAS_READY=$(playwright-cli --raw eval '() => !!document.querySelector(${JSON.stringify(canvasSelector)})' 2>/dev/null || echo "false")
CANVAS_READY="\${CANVAS_READY:-false}"
if [ "$CANVAS_READY" != "true" ]; then
  echo "[PREFLIGHT FAIL] Dashboard editor canvas not found (selector logged in the comment above)." >&2
  echo "[PREFLIGHT FAIL] Editor may not have loaded, the URL may be wrong, or login failed. Do NOT dispatch Stage 6 against a dead editor." >&2
  exit 2
fi

echo "[PREFLIGHT OK] Dashboard editor canvas confirmed. Proceeding to Stage 6 scenario dispatch."
\`\`\`

If the preflight exits non-zero, do NOT proceed with Stage 6 scenario dispatch. Diagnose the URL, auth, or environment issue first.

See \`skills/strategy-test/interaction-skills/login.md\` for the full login flow and \`skills/strategy-test/domain-skills/library/dashboard-authoring/insert-toolbar.md\` for the authoring toolbar selector rationale.
`
}

// Pure: the "## Browser session" block, pinned to ONE session named as a LITERAL.
//
// It used to open with `: "${QA_BROWSER_PW_SESSION:?…}"` and interpolate that variable
// everywhere below. A Claude-dispatched subagent never has it: buildScenarioManifest carries the
// value in `requests[].openclaw.env`, but SKILL.md's dispatch contract forwards `task` verbatim
// and the Agent tool takes no env, so there is no channel. Measured on two real
// qa-scenario-executor dispatches — `printenv QA_BROWSER_PW_SESSION` printed nothing and exited 1
// on the FIRST Bash call and on a separate later one — and the guard then aborted each unit
// before any browser action, after which both improvised a session name of their own. Same defect
// class as the screenshot dir (screenshotLocation.mjs), same fix: render the literal, name no var.
//
// `: "${QA_BROWSER_PW_SESSION:=<derived>}"` is the tempting one-liner and is WRONG. It defaults to
// the run's BASE session, which is precisely the BCIN-8171 lane-corruption path SKILL.md closes by
// killing that session before fan-out (Stage 6 Parallel Dispatch, step 2) — every lane would bind
// to a dead-by-design name. The session is a per-lane value, so the caller must resolve it
// (unitSessionName) and pass it in; there is no fallback here to fall back TO.
//
// The headed flag is `--headed`, NOT `--no-headless`. Measured against the binary
// (playwright-cli v1.60.0-alpha, `open --help`): `--no-headless` prints `Unknown option:
// --headless`, opens NOTHING, and **exits 0** — the same exit-0 trap as a refused
// `--filename`, so the bootstrap read as successful and every later call answered "is not
// open". Only the `headless: false` branch was affected, which is why it survived; the
// preflight block below carries the same bug and the same fix.
//
// The third validation — LENGTH — belongs here for the same reason as the other two: this is
// the one site every browser-driving unit prompt routes through (Stage 5 object-creator,
// Stage 5 page-builder, Stage 6 scenario executor), and it is the last orchestrator-side
// moment before the `open` it renders reaches a browser. It is NOT in deriveSessionName /
// deriveLaneSessionName, which are pure path helpers hundreds of fixtures hand long `mkdtemp`
// names — a guard there turns 340 tests across 45 files red and refuses names that never
// reach a browser at all. Over-budget is REFUSED, never truncated: see assertSessionNameFits.
export function buildSessionBootstrapBlock({ headless = true, sessionName } = {}) {
  if (typeof sessionName !== 'string' || sessionName.length === 0) {
    throw new Error('buildSessionBootstrapBlock: sessionName is required — resolve it with unitSessionName(runDir, laneSession)')
  }
  if (!SESSION_NAME_PATTERN.test(sessionName)) {
    throw new Error(`buildSessionBootstrapBlock: '${sessionName}' is not session-safe — the name is interpolated into a grep -qE pattern and a shell word, so it must match ${SESSION_NAME_PATTERN}`)
  }
  assertSessionNameFits(sessionName, 'buildSessionBootstrapBlock')
  const headedFlag = headless ? '' : ' --headed'
  return `## Browser session

This run shares playwright-cli browser sessions across its scenario and object-creation steps. **Yours is \`${sessionName}\`** — it is written out below in full because a dispatched subagent inherits no environment variables, so there is nothing to look it up from. Use that name and no other: under lane-parallel dispatch each lane has its own session and the shared base session is deliberately closed before fan-out, so an improvised or shortened name binds to a browser that is dead by design. Run this bootstrap **once** at the very start of your unit:

\`\`\`bash
# 1. Ensure your session is alive (the first unit on it launches it; later units reuse it).
#    Whole-row match, not \`grep -qw\`: \`-w\` treats \`-\` as a boundary, so a base name
#    falsely matches inside a lane row (\`- qa-RUN-w1:\`). See sessionGuardLaneCollision.test.mjs.
if ! playwright-cli list 2>/dev/null | grep -qE "^[[:space:]]*-[[:space:]]+${sessionName}:"; then
  playwright-cli -s="${sessionName}" open${headedFlag}
fi

# 2. Bind every subsequent bare \`playwright-cli\` call in this shell to that session.
export PLAYWRIGHT_CLI_SESSION="${sessionName}"
\`\`\`

After step 2, use \`playwright-cli\` commands exactly as the playwright-cli skill documents them — the \`-s=\` flag is implicit via the env var.

If you discover the session is logged out (login page appears mid-scenario), you may perform the login flow per \`skills/strategy-test/interaction-skills/login.md\` and continue. Do NOT close the session.

**Login attempt cap — at most ONE login attempt per unit.** If that attempt does not land you past the login page, **stop and report \`blocked\`** with what you saw. Do not retry, do not vary the credentials, and do not fall back to another account. Every lane authenticates as the same shared user, and the server disables that account after ~5 consecutive failed logins — so a handful of lanes each "just retrying once more" is enough to lock the account and wedge the entire run for everyone. A blocked scenario is cheap; a locked account is not.

**Do NOT call \`playwright-cli attach --cdp=…\`** — CDP-attach mode is retired for this skill. The shared session replaces it.
`
}
