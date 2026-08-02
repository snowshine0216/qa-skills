// Pure: build the "## Stage 6 preflight" block. Unlike the per-unit bootstrap beside it
// (sessionBootstrap.mjs), this block is run ONCE by the ORCHESTRATOR — not by a dispatched
// subagent — which is why it may name the credential env vars the unit block must not.
// It lives in its own module because the two have different runners, and because
// sessionBootstrap.mjs was at 209 of its 200-line limit once this block's rationale landed.

import { requireSessionName } from './sessionName.mjs'

// Default canvas selector for the Library 26.07 dashboard editor.
// Rationale: `[data-feature-id^="authoring-toolbar"]` is the most stable and
// semantically clear signal that the editor canvas is loaded and ready. The
// authoring toolbar (insert, filter, layout-mode buttons) is rendered only when
// the dashboard editor is fully mounted. It is documented across multiple
// domain-skills (insert-toolbar.md, layout-modes.md, verification.md) and is the
// canonical way to probe for editor readiness from playwright-cli eval.
export const DEFAULT_CANVAS_SELECTOR = '[data-feature-id^="authoring-toolbar"]'

// Pure: build the Stage 6 preflight block. Run ONCE by the orchestrator before
// the first Stage 6 scenario dispatch to:
//   1. Ensure the shared session is alive.
//   2. Detect a login page and authenticate if needed.
//   3. Navigate to the dashboard editor (/edit URL).
//   4. Assert the canvas is ready — exit non-zero if not (fail fast).
//
// Parameters:
//   headless       — mirrors the run's --headless flag
//   sessionName    — REQUIRED; the session this preflight opens, rendered as a literal
//   dashboardUrl   — the full /edit URL for the target dashboard (orchestrator must supply)
//   canvasSelector — CSS selector that is present when the editor canvas is ready;
//                    defaults to DEFAULT_CANVAS_SELECTOR
//
// `sessionName` used to be `$QA_BROWSER_PW_SESSION`, interpolated straight into the block —
// the last thing in this skill naming a session env var. The fifth pass kept it deliberately,
// on the sound ground that the ORCHESTRATOR runs this block, so the "no channel to a subagent"
// argument does not apply. What that reasoning missed is that the same absence made the block
// UNBUDGETABLE: it opens a browser, but there was no value for assertSessionNameFits to check
// even in principle, so an over-budget name reached `open` here and half-failed silently
// (listen EINVAL, nothing bound, `playwright-cli list` still reporting status:open) — one step
// ahead of the guard. Taking the name as a parameter is what makes the check possible at all;
// requireSessionName then routes it through the SAME assertSessionNameFits every code path
// uses. The orchestrator's source for the value is `run.json.pw_session_name`, the field that
// actually holds it — the same correction SKILL.md's "close the base session" step took.
//
// Every login fill below is scoped to the VISIBLE `#loginForm`. Measured on the live Library
// login page (tec-l-1183620, 2026-07-31): it serves THREE forms at once — `loginForm` plus the
// hidden `miscLoginForm` and `changePwdForm` — so the bare selectors this block used matched
// **3** username nodes and **5** password nodes, the fill landed on a HIDDEN form, and the
// submit did nothing. Running the block end to end is what surfaced it: it completed, printed
// `[PREFLIGHT FAIL] … the URL may be wrong, or login failed`, and left the session on
// `/auth/ui/loginPage` — indistinguishable from a bad password, which is how a selector bug
// burns the ~5-attempt MSTR lockout budget. `ensureLanesAuthed.mjs` learned exactly this during
// the BCIN-8194 pilot and scoped its own three selectors; the knowledge was never ported back
// here, and this is the other place in the skill where a login is typed. Keep them identical.
//
// One more disclosure note, learned the hard way while probing this: `--raw` keeps the password
// out of the CLI's own stdout, but it does NOT protect a caller running under `set -x`, which
// echoes the ARGV before the process starts. Do not trace this block with `set -x`.
export function buildSessionPreflightBlock({
  headless = true,
  sessionName,
  dashboardUrl,
  canvasSelector = DEFAULT_CANVAS_SELECTOR,
  configPath,
} = {}) {
  requireSessionName(sessionName, 'buildSessionPreflightBlock')
  const headedFlag = headless ? '' : ' --headed'
  const urlSnippet = dashboardUrl
    ? `"${dashboardUrl}"`
    : '"${DASHBOARD_EDIT_URL:?DASHBOARD_EDIT_URL placeholder — orchestrator must fill this before Stage 6}"'
  return `## Stage 6 preflight (run ONCE before the scenario dispatch loop)

Run this block **once** before dispatching the first Stage 6 scenario. It pays the login cost and asserts the dashboard editor is alive so all 72 scenarios start against a known-good state rather than rediscovering the same transient failures.

\`\`\`bash
# 1. Ensure the session is alive (same whole-row match as the per-unit bootstrap).
if ! playwright-cli list 2>/dev/null | grep -qE "^[[:space:]]*-[[:space:]]+${sessionName}:"; then
  playwright-cli -s="${sessionName}" --config="${configPath || 'context/playwright.config.json'}" open${headedFlag}
fi
export PLAYWRIGHT_CLI_SESSION="${sessionName}"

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
  # EVERY fill is #loginForm-scoped: the page serves three forms and a bare selector fills a
  # HIDDEN one, which submits nothing. See the note above this builder for the measurement.
  playwright-cli fill "#loginForm input[name=username], #loginForm input[name=login]" "$QA_LIBRARY_DEFAULT_USER" 2>/dev/null || \
    playwright-cli fill "#loginForm input[type=text]" "$QA_LIBRARY_DEFAULT_USER"
  # --raw is MANDATORY: without it the CLI echoes \`fill('<the real password>')\` to stdout,
  # and a bare \`fill\` echoes it too. Enter is \`press\`; \`key\` is no command (exit 1).
  playwright-cli fill "#loginForm input[type=password]" "$QA_LIBRARY_DEFAULT_PASS" --submit --raw 2>/dev/null || { \
    playwright-cli fill "#loginForm input[type=password]" "$QA_LIBRARY_DEFAULT_PASS" --raw; \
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
