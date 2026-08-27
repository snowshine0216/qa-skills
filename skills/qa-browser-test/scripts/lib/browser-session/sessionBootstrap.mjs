// Pure: build the "## Browser session" prompt block. Subagents run this once at
// the start of every Stage 5 / Stage 6 unit to ensure the shared playwright-cli
// session is alive. After bootstrap, bare `playwright-cli <cmd>` targets the
// shared browser via PLAYWRIGHT_CLI_SESSION.

import { requireSessionName } from './sessionName.mjs'
import { SESSION_OWNER_DIR, assertSessionOwnerDir, shellQuote } from './sessionOwnerDir.mjs'

// The credentials every browser-driving unit needs. The list lives here because this is the
// module every browser-driving prompt path already imports; the `${VAR:?}` guards that
// hard-fail on them are emitted by the preflight block next door (sessionPreflight.mjs), and
// `sessionPreflight.test.mjs` asserts the two never drift apart. Manifest builders declare it
// as `dispatch.requires_env` and manifestPreflight.mjs asserts it before the first dispatch.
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
// `dispatch.env`. The unit is told where to LOAD them from instead — credentialsSource.mjs.
export const BROWSER_UNIT_REQUIRED_ENV = Object.freeze([
  'QA_LIBRARY_DEFAULT_USER',
  'QA_LIBRARY_DEFAULT_PASS',
])

// Pure: the "## Browser session" block, pinned to ONE session named as a LITERAL.
//
// It used to open with `: "${QA_BROWSER_PW_SESSION:?…}"` and interpolate that variable
// everywhere below. A Claude-dispatched subagent never has it: buildScenarioManifest carries the
// value in `requests[].dispatch.env`, but SKILL.md's dispatch contract forwards `task` verbatim
// and the Agent tool takes no env, so there is no channel. Measured on two real
// qa-scenario-executor dispatches — `printenv QA_BROWSER_PW_SESSION` printed nothing and exited 1
// on the FIRST Bash call and on a separate later one — and the guard then aborted each unit
// before any browser action, after which both improvised a session name of their own. Same defect
// class as the screenshot dir (screenshotLocation.mjs), same fix: render the literal, name no var.
//
// `: "${QA_BROWSER_PW_SESSION:=<derived>}"` is the tempting one-liner and is WRONG. It defaults to
// the run's BASE session, which is precisely the BCIN-8171 lane-corruption path SKILL.md closes by
// killing that session before fan-out (Stage 6 Parallel Dispatch, step 1) — every lane would bind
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
export function buildSessionBootstrapBlock({ headless = true, sessionName, configPath, sessionOwnerDir = SESSION_OWNER_DIR } = {}) {
  requireSessionName(sessionName, 'buildSessionBootstrapBlock')
  assertSessionOwnerDir(sessionOwnerDir, 'buildSessionBootstrapBlock')
  const headedFlag = headless ? '' : ' --headed'
  const config = configPath || 'context/playwright.config.json'
  return `## Browser session

This run shares playwright-cli browser sessions across its scenario and object-creation steps. **Yours is \`${sessionName}\`** — it is written out below in full because a dispatched subagent inherits no environment variables, so there is nothing to look it up from. Use that name and no other: under lane-parallel dispatch each lane has its own session and the shared base session is deliberately closed before fan-out, so an improvised or shortened name binds to a browser that is dead by design. Run this bootstrap **once** at the very start of your unit:

\`\`\`bash
# The run-local config was produced by the connectivity preflight. It contains a proxy only
# when the direct curl probe failed and the configured fallback proxy succeeded.

# 1. Ensure your session is alive (the first unit on it launches it; later units reuse it).
#    Whole-row match, not \`grep -qw\`: \`-w\` treats \`-\` as a boundary, so a base name
#    falsely matches inside a lane row (\`- qa-RUN-w1:\`). See sessionGuardLaneCollision.test.mjs.
cd -- ${shellQuote(sessionOwnerDir)}
if ! playwright-cli list 2>/dev/null | grep -qE "^[[:space:]]*-[[:space:]]+${sessionName}:"; then
  playwright-cli -s="${sessionName}" --config="${config}" open${headedFlag}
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
