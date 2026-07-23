// skills/qa-browser-test/scripts/lib/browser-session/laneAuth.mjs
//
// Pure lane-account RESOLUTION (the decision layer) for Stage-6 parallel dispatch (A6).
// The prompt-text bash auth block (buildLaneAuthBlock in lanePreflight.mjs) silently falls
// back per-lane to the shared QA_LIBRARY_DEFAULT_USER/PASS account whenever a lane's own
// QA_LANE_<k>_USER/PASS is unset — so a run can end up "parallel" while every lane is
// actually the SAME account, corrupting each other's server-side per-user state. This
// module decides, BEFORE any lane is opened, whether every lane has its own distinct,
// complete account; if not, it returns a loud reason and the caller (Task 5's I/O auth
// verb) must fall back to exactly one serial lane on the default account rather than
// silently sharing a session across lanes.
//
// No I/O: takes an env-like object (e.g. `process.env`, or a plain test fixture) and the
// resolved lane count (see envParser.mjs#resolveLaneCount), and returns a decision object.
// Passwords are NEVER read into the return value — only the var NAME (`passVar`) is
// returned; the value is read by the I/O layer at auth time (Task 5).

import { laneCredEnvVars } from './lanePreflight.mjs'

// Pure: true when a value is unset, null, or blank (whitespace-only) — all count as missing.
function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === ''
}

// Pure: for each requested lane, collect the env var NAMES (never values) of any missing
// or blank user/pass. Order follows lane order, user before pass within a lane.
function collectMissingVars(env, laneNumbers) {
  const missing = []
  for (const lane of laneNumbers) {
    const { userVar, passVar } = laneCredEnvVars(lane)
    if (isBlank(env[userVar])) missing.push(userVar)
    if (isBlank(env[passVar])) missing.push(passVar)
  }
  return missing
}

// Pure: read each lane's { lane, user, passVar } from the env — assumes completeness has
// already been validated by collectMissingVars. Never reads/returns the password value.
function readLaneAccounts(env, laneNumbers) {
  return laneNumbers.map((lane) => {
    const { userVar, passVar } = laneCredEnvVars(lane)
    return { lane, user: env[userVar], passVar }
  })
}

// Pure: group resolved lane accounts by user, returning only the users that collide
// across 2+ lanes, each as { user, lanes: [lane, ...] } ordered by first occurrence.
function findDuplicateUsers(laneAccounts) {
  const lanesByUser = new Map()
  for (const { lane, user } of laneAccounts) {
    lanesByUser.set(user, [...(lanesByUser.get(user) ?? []), lane])
  }
  return [...lanesByUser.entries()]
    .filter(([, lanes]) => lanes.length > 1)
    .map(([user, lanes]) => ({ user, lanes }))
}

/**
 * Pure: decide how Stage-6 should authenticate its lanes.
 *
 * @param {Record<string, unknown>} envLike - env-like source of QA_LANE_<k>_USER/PASS.
 * @param {number} laneCount - resolved lane count (see envParser.mjs#resolveLaneCount).
 * @returns {
 *   { mode: 'serial' } |
 *   { mode: 'parallel', lanes: Array<{ lane: number, user: string, passVar: string }> } |
 *   { mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_MISSING', detail: string[] } } |
 *   { mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_DUPLICATE', detail: Array<{ user: string, lanes: number[] }> } }
 * }
 *   Serial (laneCount === 1) never needs lane accounts. A fallback is always LOUD: the
 *   reason names the exact missing var(s) or the colliding lane/user pairs — never a
 *   silent same-account degrade. Parallel lanes never share an account.
 */
export function resolveLaneAccounts(envLike, laneCount) {
  if (laneCount === 1) return { mode: 'serial' }

  const env = envLike ?? {}
  const laneNumbers = Array.from({ length: laneCount }, (_, i) => i + 1)

  const missing = collectMissingVars(env, laneNumbers)
  if (missing.length > 0) {
    return { mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_MISSING', detail: missing } }
  }

  const laneAccounts = readLaneAccounts(env, laneNumbers)
  const duplicates = findDuplicateUsers(laneAccounts)
  if (duplicates.length > 0) {
    return { mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_DUPLICATE', detail: duplicates } }
  }

  return { mode: 'parallel', lanes: laneAccounts }
}

/**
 * Pure: render a `serial-fallback` reason as a single operator-facing warning line.
 * Callers (Task 5/7) MUST log this — the fallback is a contract requirement to be LOUD,
 * never a silent same-account degrade. Never includes a password value (reasons only ever
 * carry var names / lane numbers / usernames).
 *
 * @param {{ code: string, detail: unknown }} reason
 * @returns {string}
 */
export function formatLaneFallbackWarning(reason) {
  if (!reason) return '[LANE-ACCOUNTS] falling back to 1 serial lane on the default account — no reason given.'

  if (reason.code === 'LANE_ACCOUNTS_MISSING') {
    return `[LANE-ACCOUNTS] falling back to 1 serial lane on the default account — missing/blank: ${reason.detail.join(', ')}. Set QA_LANE_<k>_USER and QA_LANE_<k>_PASS for every lane to run parallel.`
  }

  if (reason.code === 'LANE_ACCOUNTS_DUPLICATE') {
    const collisions = reason.detail.map((d) => `user "${d.user}" on lanes ${d.lanes.join(',')}`).join('; ')
    return `[LANE-ACCOUNTS] falling back to 1 serial lane on the default account — duplicate accounts: ${collisions}. Parallel lanes must each use a distinct account.`
  }

  return `[LANE-ACCOUNTS] falling back to 1 serial lane on the default account — unrecognized reason code "${reason.code}".`
}
