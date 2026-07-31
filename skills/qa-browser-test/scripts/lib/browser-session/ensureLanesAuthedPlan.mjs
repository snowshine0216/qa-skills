// skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthedPlan.mjs
//
// Pure helpers for ensureLanesAuthed.mjs (Checklist 3 / Task 5, A6): which lanes to
// authenticate, and how to classify a lane's final href. No I/O — deterministic given
// inputs, so these are unit-testable without a runCli stub at all.

import { deriveLaneSessionName, assertSessionNameFits } from './sessionName.mjs'

// Ported from lanePreflight.mjs's now-retired buildEnsureLanesAuthedBlock `case` markers
// (`*loginPage*|*/auth/ui/*`) — MSTR's login page is often SAME-ORIGIN as the app (just a
// different path), so this must be checked independently of, and before, origin-equality.
const LOGIN_MARKER_RE = /loginPage|\/auth\/ui\//i

// Pure: parse `href`'s origin, or null if unparseable — never throws.
function safeOrigin(href) {
  try { return new URL(href).origin } catch { return null }
}

// Pure: decide authed/failed from a lane's final href vs. the configured app URL.
export function classifyLaneOrigin(finalHref, appUrl) {
  if (typeof finalHref !== 'string' || finalHref.trim() === '') {
    return { status: 'failed', final_origin: null, error: 'no href observed after the login attempt' }
  }
  if (LOGIN_MARKER_RE.test(finalHref)) {
    return { status: 'failed', final_origin: safeOrigin(finalHref), error: 'still on a login page after the auth attempt' }
  }
  const observedOrigin = safeOrigin(finalHref)
  if (!observedOrigin) {
    return { status: 'failed', final_origin: null, error: 'final href is not a valid URL' }
  }
  const expectedOrigin = safeOrigin(appUrl)
  if (expectedOrigin && observedOrigin !== expectedOrigin) {
    return { status: 'failed', final_origin: observedOrigin, error: `final origin does not match app origin ${expectedOrigin}` }
  }
  return { status: 'authed', final_origin: observedOrigin }
}

// Pure: name lane k's session and refuse it if it cannot bind a socket. This is the SECOND
// of the two sites where a session is actually opened (ensureLanesAuthed's `open`, the only
// one that also spends a real login attempt against the ~5-failure lockout). It lives in the
// pure planner rather than in authenticateLane so the WHOLE plan is refused before the first
// CLI call — otherwise a 4-lane run opens lane 1, discovers lane 2's name is too long, and
// leaves an orphan browser that `playwright-cli list` keeps reporting as healthy.
function laneTargetSession(runDir, lane) {
  const session = deriveLaneSessionName(runDir, lane)
  assertSessionNameFits(session, 'buildAuthPlan')
  return session
}

// Pure: the default-account lane used for 'serial'/'serial-fallback' — always lane 1's
// session, authenticated as the shared QA_LIBRARY_DEFAULT_USER/PASS account.
function defaultAccountLane(runDir, env) {
  return { lane: 1, session: laneTargetSession(runDir, 1), user: env.QA_LIBRARY_DEFAULT_USER, passVar: 'QA_LIBRARY_DEFAULT_PASS' }
}

// Pure: the lane targets to authenticate for a resolveLaneAccounts() decision.
// 'parallel' -> one target per resolved lane account, optionally narrowed to `onlyLanes`
// (an array of 1-based lane numbers — dispatch-batch's lane-auth-scope fix passes only the
// lanes it is actually about to dispatch on this round, so a partial replay never re-spends
// a real login attempt against every configured lane). Omit/undefined `onlyLanes` keeps the
// full plan — the pre-existing behavior for every other caller (the standalone
// `ensure-lanes-authed` CLI verb, and every existing test). 'serial'/'serial-fallback' ->
// always exactly one target (the shared default account on lane 1), never narrowed.
export function buildAuthPlan(runDir, decision, env, onlyLanes) {
  if (decision.mode === 'parallel') {
    const lanes = Array.isArray(onlyLanes)
      ? decision.lanes.filter((l) => onlyLanes.includes(l.lane))
      : decision.lanes
    return lanes.map(({ lane, user, passVar }) => ({ lane, session: laneTargetSession(runDir, lane), user, passVar }))
  }
  return [defaultAccountLane(runDir, env)]
}

// Pure: read a STRING return value out of `playwright-cli --raw eval` stdout.
//
// `--raw` serializes the value as JSON, so a string href arrives QUOTED —
// `"https://host/app"\n`, not `https://host/app`. Passing the quoted form straight to
// `new URL()` throws, so classifyLaneOrigin returned `final href is not a valid URL` for
// EVERY lane, including lanes that had authenticated perfectly — the verb could never
// report `authed` at all. The unit stub emitted a BARE href, which is why nothing caught
// it. Falls back to the trimmed raw text when the payload is not JSON, so a future
// plain-string CLI output keeps working rather than becoming a new silent failure.
export function unwrapEvalString(stdout) {
  const text = String(stdout ?? '').trim()
  if (text === '') return ''
  try {
    const parsed = JSON.parse(text)
    return typeof parsed === 'string' ? parsed : text
  } catch {
    return text
  }
}
