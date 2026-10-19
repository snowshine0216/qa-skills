// skills/qa-browser-test/scripts/lib/browser-session/laneAuth.mjs
//
// Pure lane-account RESOLUTION (the decision layer) for Stage-6 parallel dispatch (A6).
// The prompt-text bash auth block this replaced (the now-retired buildLaneAuthBlock in
// lanePreflight.mjs) silently fell back per-lane to the shared QA_LIBRARY_DEFAULT_USER/PASS
// account whenever a lane's own QA_LANE_<k>_USER/PASS was unset — so a run could end up
// "parallel" while every lane was actually the SAME account, corrupting each other's
// server-side per-user state. This module decides, BEFORE any lane is opened, whether every
// lane has its own distinct, complete account; if not, it returns a loud reason and the
// caller (the `ensure-lanes-authed` I/O verb) falls back to exactly one serial lane on the
// default account rather than silently sharing a session across lanes.
//
// No I/O: takes an env-like object (e.g. `process.env`, or a plain test fixture) and the
// resolved lane count (see envParser.mjs#resolveLaneCount), and returns a decision object.
// Passwords are NEVER read into the return value — only the var NAME (`passVar`) is
// returned; the value is read by the I/O layer at auth time (Task 5).

import { hasRequiredLibraryPolicy, requiredLibraryAccounts } from '../environment/libraryExecutionPolicy.mjs'
import { laneCredEnvVars } from './lanePreflight.mjs'
import { MAX_LANES } from './sessionName.mjs'

// Pure: true when a value is unset, null, or blank (whitespace-only) — all count as missing.
function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === ''
}

// Pure: laneCount must be an integer in [1, MAX_LANES] — resolveLaneCount() (see
// envParser.mjs) already guarantees this range, so any other value reaching here is a
// caller bug, not a runtime condition to coerce/clamp around. Fail loud rather than
// silently guessing a lane count, since a wrong guess could silently corrupt the
// parallel/serial decision below.
function assertValidLaneCount(laneCount) {
  const isValidInt = typeof laneCount === 'number' && Number.isInteger(laneCount) &&
    laneCount >= 1 && laneCount <= MAX_LANES
  if (isValidInt) return
  const err = new Error(
    `resolveLaneAccounts: invalid laneCount ${String(laneCount)} (typeof ${typeof laneCount}) — ` +
    `must be an integer in [1, ${MAX_LANES}]. resolveLaneCount() guarantees this range; ` +
    `any other value is a caller bug.`
  )
  err.code = 'LANE_COUNT_INVALID'
  throw err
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

function parallelLaneDecision(env, laneNumbers) {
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

// Pure: group resolved lane accounts by NORMALIZED username (trim + lowercase), returning
// only the users that collide across 2+ lanes, each as { user, lanes: [lane, ...] }
// ordered by first occurrence.
//
// Why normalize: the contract invariant is "never run parallel lanes on a shared
// account" — that must hold even if the auth server itself trims whitespace or
// case-folds login IDs. Comparing raw strings would let ' alice ' vs 'alice', or
// 'Alice' vs 'alice', slip through as "distinct" when they resolve to the same
// underlying account, landing two lanes on one session. Normalization covers ASCII
// whitespace/case variance (trim + toLowerCase) — the common MSTR username shape; it does
// NOT strip invisible Unicode (e.g. U+200B) or apply locale-aware case-folding (e.g. Turkish
// İ), so the "never wrongly-parallel" guarantee holds for ASCII variance, not absolutely.
// The reported `user` is the normalized form (the shared account identity being flagged);
// original (untrimmed, case-preserved) strings are what `resolveLaneAccounts` returns in
// `lanes[].user` for the parallel-mode output.
function findDuplicateUsers(laneAccounts) {
  const lanesByNormalizedUser = new Map()
  for (const { lane, user } of laneAccounts) {
    const key = String(user).trim().toLowerCase()
    lanesByNormalizedUser.set(key, [...(lanesByNormalizedUser.get(key) ?? []), lane])
  }
  return [...lanesByNormalizedUser.entries()]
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
 * @throws {Error} with `err.code === 'LANE_COUNT_INVALID'` if laneCount is not an
 *   integer in [1, MAX_LANES] — resolveLaneCount() guarantees that range, so any other
 *   value reaching here is a caller bug and must fail loud rather than being coerced.
 */
export function resolveLaneAccounts(envLike, laneCount) {
  if (hasRequiredLibraryPolicy(envLike)) return requiredLibraryAccounts(envLike, laneCount)
  assertValidLaneCount(laneCount)
  if (laneCount === 1) return { mode: 'serial' }

  const env = envLike ?? {}
  const laneNumbers = Array.from({ length: laneCount }, (_, i) => i + 1)
  return parallelLaneDecision(env, laneNumbers)
}

export function resolveSparseLaneAccounts(envLike, laneNumbers) {
  if (!Array.isArray(laneNumbers) || laneNumbers.length === 0) {
    throw new Error('resolveSparseLaneAccounts: at least one lane is required')
  }
  for (const lane of laneNumbers) assertValidLaneCount(lane)
  if (new Set(laneNumbers).size !== laneNumbers.length) {
    throw new Error('resolveSparseLaneAccounts: lane numbers must be unique')
  }
  return parallelLaneDecision(envLike ?? {}, laneNumbers)
}

/**
 * Pure: how many lanes may actually be USED given a decision. Only `parallel` — every lane
 * holding its own distinct, complete account — may fan out; `serial` and `serial-fallback`
 * both collapse to exactly one.
 *
 * CRITICAL 1 (post-checklist-3 review): callers used to size their fan-out from
 * `resolveLaneCount` alone and treat this module's decision as purely informational, so a
 * `serial-fallback` run still dispatched N concurrent lanes — every one of them logging in as
 * the SAME shared QA_LIBRARY_DEFAULT_USER account. That is the exact contamination this
 * module exists to prevent (SKILL.md: never a silent same-account parallel run), so the
 * narrowing belongs here, next to the decision, not re-derived per caller.
 *
 * @param {{ mode: string }} decision - a resolveLaneAccounts result.
 * @param {number} laneCount - the resolved lane count the decision was made against.
 * @returns {number} laneCount for `parallel`, otherwise 1.
 */
export function effectiveLaneCount(decision, laneCount) {
  if (decision?.mode === 'setup-blocked') return 0
  return decision?.mode === 'parallel' ? laneCount : 1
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
