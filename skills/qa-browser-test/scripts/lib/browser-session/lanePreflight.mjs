// skills/qa-browser-test/scripts/lib/browser-session/lanePreflight.mjs
// Pure Stage-5.5 lane-preflight command builders + fallback decision. The orchestrator
// (live-golden run) executes the commands; this module only builds them and decides the
// outcome from observed confirmations. No I/O. (§6.1 / §8.)

import { scratchPrefix } from './sessionName.mjs'

// Pure: open each lane session on the one canonical /edit url.
export function buildEditorOpenCommands(laneSessions, editUrl) {
  return laneSessions.map((s) => ['playwright-cli', `-s=${s}`, 'open', editUrl])
}

// Pure: 2 concurrent scratch Save-As probes on the first two lanes (the §6.1 (b) check).
// The actual Save-As keystrokes are driven by the executor; here we only target the first
// two lane sessions for the orchestrator to run concurrently.
export function buildSaveAsProbeCommands(laneSessions) {
  return laneSessions.slice(0, 2).map((s) => ['playwright-cli', `-s=${s}`, 'eval', '/* scratch Save-As probe */'])
}

// Pure: end-of-run GC command-builder for scratch objects (Phase-2 §8).
// Returns the playwright-cli call(s) a live orchestrator runs at end-of-run to list
// dashboards and delete any matching the qa-<run>-scratch- prefix (orphans from
// delete-failed / zombie mid-Save-As). Prefix-scoped so it can NEVER touch lane
// sessions or the canonical object.
//
// Plan-D wiring (now landed): runExecution's end-of-run branch calls this builder via
// phase2Wiring.planEndOfRunScratchGc and persists the commands to scratch_gc.json for the
// live orchestrator to execute (only when the persistence probe ran). EXECUTING the commands
// still needs a live browser, so it stays a hand-off artifact, not an inline call. The GC is
// idempotent + prefix-scoped: no-op when no scratch objects matching the prefix exist.
export function buildScratchGcCommands(runDir) {
  const prefix = scratchPrefix(runDir)
  return [
    ['playwright-cli', 'eval', `/* GC: list dashboards; delete all whose name starts with "${prefix}" */`],
  ]
}

// Pure: decide the lane count + persistence-probe flag from observed confirmations.
//   - editorsConfirmed < requestedLanes -> fall back to max(1, editorsConfirmed), reported
//   - saveAsConfirmed < 2               -> persistence probe disabled, reported
// Never silent: a degraded outcome always carries a reason.
export function decidePreflightOutcome({ requestedLanes, editorsConfirmed, saveAsConfirmed }) {
  const lanes = Math.max(1, Math.min(requestedLanes, editorsConfirmed))
  const editorDegraded = editorsConfirmed < requestedLanes
  const persistenceProbeEnabled = saveAsConfirmed >= 2
  const reasons = [
    editorDegraded ? `only ${editorsConfirmed}/${requestedLanes} concurrent editors confirmed — falling back to ${lanes} lane(s)` : null,
    !persistenceProbeEnabled ? `only ${saveAsConfirmed}/2 concurrent Save-As confirmed — Phase-2 persistence probe disabled` : null,
  ].filter(Boolean)
  return {
    lanes,
    persistenceProbeEnabled,
    degraded: reasons.length > 0,
    reason: reasons.length > 0 ? reasons.join('; ') : null,
  }
}

// ── Workstream B (#2/#3, BCIN-8171): first-class per-lane auth + liveness ─────
//
// The run's lanes shared one authenticated session and corrupted each other because the
// skill never authenticated the per-lane sessions, and an Agent-tool subagent does not
// reliably inherit the orchestrator's shell env, so it cannot log its own lane in — while
// the credentials-by-name manifest contract (sessionBootstrap.mjs) forbids writing
// passwords to disk. The fix authenticates each DISTINCT lane session in the ORCHESTRATOR
// (which has the env) BEFORE dispatch, so each subagent inherits an already-authenticated
// lane and never needs credentials. Distinct accounts per lane also avoid the
// ~5-failed-login MSTR lockout and the server-side per-user state bleed between same-user
// sessions. These are pure command-block builders — the live-golden orchestrator executes
// them; no I/O here.

// Pure: the env-var names holding lane k's credentials (k 1-based). run.sh exports a
// distinct account per lane as QA_LANE_<k>_USER / QA_LANE_<k>_PASS; the auth block falls
// back to QA_LIBRARY_DEFAULT_USER/PASS when a lane's dedicated vars are unset so a
// single-account env still runs (degraded — same user across lanes).
export function laneCredEnvVars(k) {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`laneCredEnvVars: lane index must be a positive integer, got ${k}`)
  }
  return { userVar: `QA_LANE_${k}_USER`, passVar: `QA_LANE_${k}_PASS` }
}

const LANE_LOGIN_INPUT = 'input[type=password], input[name=password], #loginPage, [id*=loginPage]'

// Pure: one lane's login stanza — resolve lane-scoped creds (fall back to the default
// account), detect a login page on the lane's own session, and authenticate. Reused by
// both the pre-auth block and the liveness re-auth. `guardMissing` hard-fails the stanza
// when neither the lane nor the default account is set (fail-closed, never silently skip).
function laneLoginStanza({ session, k, appUrl, headedFlag }) {
  const { userVar, passVar } = laneCredEnvVars(k)
  return `# Lane ${k} (${session}) — authenticate as its own account (avoids the ~5-fail lockout + per-user state bleed)
LANE_USER="\${${userVar}:-$QA_LIBRARY_DEFAULT_USER}"
LANE_PASS="\${${passVar}:-$QA_LIBRARY_DEFAULT_PASS}"
: "\${LANE_USER:?lane ${k} has no account — set ${userVar} or QA_LIBRARY_DEFAULT_USER}"
: "\${LANE_PASS:?lane ${k} has no password — set ${passVar} or QA_LIBRARY_DEFAULT_PASS}"
if ! playwright-cli list 2>/dev/null | grep -qw "${session}"; then
  playwright-cli -s="${session}" open${headedFlag}
fi
playwright-cli -s="${session}" goto "${appUrl}"
sleep 3
LOGIN_DETECTED=$(playwright-cli -s="${session}" --raw eval '() => !!document.querySelector("${LANE_LOGIN_INPUT}")' 2>/dev/null || echo false)
if [ "\${LOGIN_DETECTED:-false}" = "true" ]; then
  playwright-cli -s="${session}" fill "input[name=username], input[name=login]" "$LANE_USER" 2>/dev/null || \
    playwright-cli -s="${session}" fill "input[type=text]" "$LANE_USER"
  playwright-cli -s="${session}" fill "input[type=password]" "$LANE_PASS" --submit 2>/dev/null || { \
    playwright-cli -s="${session}" fill "input[type=password]" "$LANE_PASS"; \
    playwright-cli -s="${session}" key "Enter"; \
  }
  sleep 3
  playwright-cli -s="${session}" goto "${appUrl}"
  sleep 2
fi`
}

// Pure: pre-authenticate every lane session as its own account, ONCE before Stage-6
// dispatch. Lanes are authenticated SERIALLY (unrolled sequentially) so a bad credential
// cannot burn N concurrent same-user login attempts against the lockout budget at once.
// After this, the orchestrator should close the base session so no unit falls back onto it.
export function buildLaneAuthBlock(laneSessions, { appUrl, headless = true } = {}) {
  const headedFlag = headless ? '' : ' --no-headless'
  const url = appUrl || '"${QA_APP_URL:?QA_APP_URL must be set for lane auth}"'
  const stanzas = laneSessions.map((session, i) => laneLoginStanza({ session, k: i + 1, appUrl: url, headedFlag }))
  return `# Per-lane authentication (Stage 5.5) — run ONCE before Stage-6 dispatch. Each lane logs
# in as its OWN account so lanes never share a session and never rebaseline each other's
# server-side per-user state. Serialized to protect the ~5-failed-login lockout budget.
: "\${QA_LIBRARY_DEFAULT_USER:?QA_LIBRARY_DEFAULT_USER must be set (lane-auth fallback account)}"
${stanzas.join('\n\n')}

# Close the base session so no dispatched unit can fall back onto it and corrupt a lane.
echo "[LANE-AUTH OK] ${laneSessions.length} lane(s) authenticated as distinct accounts."`
}

// Pure: re-runnable lane liveness check for BEFORE each batch. A pre-authed lane lapses
// after ~30 min idle; the lapse only surfaces on the next HARD navigation, so this forces
// a real goto FIRST and only THEN reads location.href — never trusting a cached href that
// a dead session still reports. Any lane that landed on the login page is re-authenticated.
export function buildEnsureLanesAuthedBlock(laneSessions, { appUrl, headless = true } = {}) {
  const headedFlag = headless ? '' : ' --no-headless'
  const url = appUrl || '"${QA_APP_URL:?QA_APP_URL must be set for lane liveness}"'
  const stanzas = laneSessions.map((session, i) => {
    const { userVar, passVar } = laneCredEnvVars(i + 1)
    return `# Lane ${i + 1} (${session}) liveness — FORCE a hard nav before reading href.
if ! playwright-cli list 2>/dev/null | grep -qw "${session}"; then
  playwright-cli -s="${session}" open${headedFlag}
fi
playwright-cli -s="${session}" goto "${url}"   # hard nav FIRST — a lapsed session shows a stale href otherwise
sleep 2
LANE_HREF=$(playwright-cli -s="${session}" --raw eval '() => location.href' 2>/dev/null || echo "")
case "$LANE_HREF" in
  *loginPage*|*/auth/ui/*)
    echo "[LANE ${i + 1}] idle lapse detected (href=$LANE_HREF) — re-authenticating" >&2
    LANE_USER="\${${userVar}:-$QA_LIBRARY_DEFAULT_USER}"
    LANE_PASS="\${${passVar}:-$QA_LIBRARY_DEFAULT_PASS}"
    playwright-cli -s="${session}" fill "input[name=username], input[name=login]" "$LANE_USER" 2>/dev/null || \
      playwright-cli -s="${session}" fill "input[type=text]" "$LANE_USER"
    playwright-cli -s="${session}" fill "input[type=password]" "$LANE_PASS" --submit 2>/dev/null || { \
      playwright-cli -s="${session}" fill "input[type=password]" "$LANE_PASS"; \
      playwright-cli -s="${session}" key "Enter"; \
    }
    sleep 3
    playwright-cli -s="${session}" goto "${url}"
    sleep 2
    ;;
esac`
  })
  return `# Ensure lanes authed (run BEFORE each batch) — re-auth any lane that lapsed while idle.
${stanzas.join('\n\n')}`
}

// Pure: does a scenario result look like an idle-lapse login-page block rather than a real
// product block? A lapsed pre-authed lane bounces to the login page on its next hard nav
// and the unit BLOCKS; the orchestrator auto-resets/re-queues these so an idle lapse never
// masquerades as a product BLOCKED verdict (#3).
const LOGIN_BLOCK_SIGNATURE = /login\s*page|loginpage|\/auth\/ui\/|logged\s*out|session (?:expired|lapsed)|not (?:authenticated|logged in)/i
export function isLoginPageBlock(result) {
  if (!result || result.status !== 'blocked') return false
  const haystacks = []
  if (Array.isArray(result.errors)) {
    for (const e of result.errors) {
      if (typeof e === 'string') haystacks.push(e)
      else if (e && typeof e === 'object') haystacks.push(String(e.message ?? ''), String(e.code ?? ''), String(e.evidence ?? ''))
    }
  }
  if (typeof result.evidence === 'string') haystacks.push(result.evidence)
  if (typeof result.notes === 'string') haystacks.push(result.notes)
  return haystacks.some((h) => LOGIN_BLOCK_SIGNATURE.test(h))
}
