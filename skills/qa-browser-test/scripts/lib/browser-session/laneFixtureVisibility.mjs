// skills/qa-browser-test/scripts/lib/browser-session/laneFixtureVisibility.mjs
// #477 — can the Stage-6 lane accounts actually SEE what Stage 5 created?
//
// lanePreflight/laneAuth/ensureLanesAuthed validate credential completeness, account
// distinctness and login liveness. All three passed for BCIN-8194: lane_auth.json reported
// "parallel", all 5 lanes (ai-admin-1..5) authed, three minutes before the first dispatch.
// Green, and wrong — Stage 5 had created every SUB_* fixture in mstr1's own per-user My
// Subscriptions, which no ai-admin-N account can see. The run was downgraded to one serial
// lane mid-flight, after the first scenario hit it live.
//
// This is a VISIBILITY question, not an auth question, which is why none of the existing
// checks could have caught it — and everything needed was already on disk: the creation
// account, the planned lane accounts, and each fixture's own object_type.
//
// Pure apart from applyFixtureVisibility at the bottom, which is the single I/O boundary:
// it reads the objects manifest so ensureLanesAuthed does not have to know this check's inputs.

import { hasRequiredLibraryPolicy, librarySetupBlocked } from '../environment/libraryExecutionPolicy.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'

// Object types scoped to the creating USER rather than shared across a project. Deliberately
// narrow and evidence-backed: `subscription` is the one BCIN-8194 proved, where a
// subscription lives in the creator's My Subscriptions and is invisible to every other
// account. Dashboards, reports and documents created in a shared folder are visible to all,
// which is why the pilot's DSH_/RPT_/DOC_ fixtures worked fine on the lane accounts.
//
// Add a type here only with evidence that it is genuinely per-user — a false entry
// needlessly downgrades healthy parallel runs to serial.
export const PER_USER_SCOPED_OBJECT_TYPES = new Set(['subscription'])

// Pure: normalize a username for COMPARISON only — the same trim + lowercase rule
// laneAuth.findDuplicateUsers uses, so "is this the same account" answers consistently in
// both places. Covers ASCII whitespace/case variance (the common MSTR username shape); it
// does not strip invisible Unicode or apply locale-aware case folding.
const normalizeUser = (user) => String(user ?? '').trim().toLowerCase()

/** Pure: the manifest entries whose visibility is scoped to whoever created them. */
export function perUserScopedObjects(objects) {
  return (objects ?? []).filter((o) => PER_USER_SCOPED_OBJECT_TYPES.has(o?.object_type))
}

/**
 * Pure: the visibility risk in this run's configuration, or null when there is none.
 *
 * Fires only when ALL of these hold, because each one alone is fine:
 *   - the run intends to go PARALLEL (a serial run uses the creating account and sees
 *     everything; a run already falling back to serial has its own louder reason),
 *   - Stage 5 created at least one per-user-scoped fixture,
 *   - at least one lane account is NOT the creating account.
 *
 * An unknown creation account returns null rather than guessing. It cannot be compared, and
 * inventing a mismatch would downgrade healthy parallel runs for no reason.
 *
 * @returns {null | { code: 'LANE_ACCOUNTS_CANNOT_SEE_FIXTURES', detail: object }}
 */
export function laneFixtureVisibilityRisk({ decision, creationUser, objects }) {
  if (decision?.mode !== 'parallel') return null

  const creator = normalizeUser(creationUser)
  if (creator === '') return null

  const hidden = perUserScopedObjects(objects)
  if (hidden.length === 0) return null

  const blindLanes = (decision.lanes ?? []).filter((l) => normalizeUser(l.user) !== creator)
  if (blindLanes.length === 0) return null

  return {
    code: 'LANE_ACCOUNTS_CANNOT_SEE_FIXTURES',
    detail: {
      creation_user: String(creationUser).trim(),
      lane_users: blindLanes.map((l) => String(l.user).trim()),
      hidden_objects: hidden.map((o) => o.name),
    },
  }
}

/**
 * Pure: the operator-facing warning. Names the accounts and the fixtures, because the
 * operator's next decision is either "re-run Stage 5 as a lane account" or "accept serial" —
 * and neither is possible from a bare "visibility risk".
 */
export function formatFixtureVisibilityWarning(reason) {
  const { creation_user, lane_users, hidden_objects } = reason.detail
  return `[LANE-ACCOUNTS] falling back to 1 serial lane — Stage 5 created ${hidden_objects.length} ` +
    `per-user fixture(s) as "${creation_user}" (${hidden_objects.join(', ')}), which lane account(s) ` +
    `${lane_users.join(', ')} cannot see. Parallel lanes would block on missing fixtures. ` +
    `Create per-user fixtures as a lane account, or run serially as the creating account.`
}

/**
 * I/O: narrow a `parallel` decision to serial when the lane accounts could not SEE the
 * fixtures Stage 5 created (#477). Reads the objects manifest — the only new input this
 * check needs, and the one place recording each fixture's object_type.
 *
 * A missing/unreadable manifest yields no risk: with nothing known about what was created,
 * there is no evidence of a mismatch, and downgrading on a guess would cost every parallel
 * run its lanes for nothing.
 */
export async function applyFixtureVisibility(runDir, decision, envInfo) {
  if (decision.mode !== 'parallel') return decision
  const required = hasRequiredLibraryPolicy(envInfo)
  const manifest = await readObjectsManifest(runDir).catch((error) => {
    if (required) throw librarySetupBlocked({ code: 'LANE_FIXTURES_UNREADABLE', detail: 'cannot verify per-user fixture visibility from objects manifest' })
    return null
  })
  const objects = manifest?.strategy_objects ?? manifest?.objects ?? []
  if (required && perUserScopedObjects(objects).length > 0) {
    throw librarySetupBlocked({ code: 'LANE_ACCOUNTS_CANNOT_SEE_FIXTURES',
      detail: 'per-user fixture visibility for all assigned accounts requires preparation evidence' })
  }
  const risk = laneFixtureVisibilityRisk({
    decision,
    creationUser: envInfo.QA_LIBRARY_DEFAULT_USER,
    objects,
  })
  return risk ? { mode: 'serial-fallback', reason: risk } : decision
}
