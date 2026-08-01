// skills/qa-browser-test/scripts/lib/object-provisioning/objectFreshnessReconcile.mjs
// BCIN-8194 Phase 3a Step 3: the v3 freshness gate + reconcile, extracted from
// objectCreationStage.mjs's runObjectCreation, where it ran before the pending
// lists were computed. The pure decisions (persist-or-not, the mass-descope
// diagnostic text) are separated from the I/O so they can be asserted directly.
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { assertObjectsFreshForV3, reconcileObjectsToCreate, everyReferencedObjectDemoted } from '../coverage-contract/v3ObjectReconcile.mjs'
import { updateObjectStatus } from './objectsManifest.mjs'
import { recordGateOutcome } from '../trace/gateTrace.mjs'

// Safety net (Fix E) for the "mass-descope" case: every referencing iteration binding's
// object got marked out_of_scope in one reconcile call, so the entire
// iteration_fixture_bindings set is unreachable against the plan/manifest crosswalk.
const MASS_DESCOPE_PROBLEM =
  'v3 reconcile marked every fixture-bound object out_of_scope in this run — the entire ' +
  'iteration_fixture_bindings set is unreachable against the current plan/manifest crosswalk.'
const MASS_DESCOPE_ACTION =
  'This is unusual and worth a human look before trusting this run\'s Stage 5 outcome as ' +
  'genuinely clean — verify the plan/manifest are actually in sync (not a reconcile defect) ' +
  'before proceeding.'

/**
 * Pure: should this reconcile result be written back?
 *
 * Unlike the profiles merge, reconcileObjectsToCreate ALWAYS returns a NEW
 * top-level object for a v3 manifest (it spreads strategy_objects/
 * standalone_files through .map() unconditionally, even when no individual
 * entry's status actually changed) — verified against v3ObjectReconcile.mjs and
 * its tests. A bare `reconciled !== objectsToCreate` would therefore be true on
 * every v3 entry into this stage, forcing an unnecessary commit-lock write on
 * every resume. Compare by value instead, matching the profiles block's own
 * JSON.stringify style.
 */
export function reconcileNeedsPersist(reconciled, current) {
  return JSON.stringify(reconciled) !== JSON.stringify(current)
}

/**
 * A v3 run's objects_to_create (Stage 2 / dependency_classification output) must be stamped
 * with the SAME plan revision the frozen manifest was built from (Task 1's
 * source_plan_sha256 stamp vs. the manifest's plan_sha256) — assertObjectsFreshForV3 throws
 * typed OBJECTS_TO_CREATE_STALE, uncaught, when it is not (fail closed: blocks Stage 5
 * entirely rather than dispatching against a plan that moved out from under Stage 2). A
 * v1/v2 manifest (or none — e.g. run pre-dates v3, or is still mid Stage 3) makes both
 * assertObjectsFreshForV3 and reconcileObjectsToCreate no-ops (see v3ObjectReconcile.mjs).
 */
export async function applyV3FreshnessReconcile(runDir, objectsToCreate) {
  const frozenManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (frozenManifest?.coverage_contract_version !== 3) return objectsToCreate

  try {
    assertObjectsFreshForV3({ objectsToCreate, manifest: frozenManifest })
    await recordGateOutcome(runDir, {
      stage: 'object_creation', gate: 'v3_object_freshness', verdict: 'pass',
    })
  } catch (error) {
    await recordGateOutcome(runDir, {
      stage: 'object_creation', gate: 'v3_object_freshness', verdict: 'fail',
      violations: [error instanceof Error ? error.message : String(error)],
    })
    throw error
  }
  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = existsSync(qaPlanPath) ? await readFile(qaPlanPath, 'utf8') : ''
  const parsedPlan = parseQaPlan(qaPlanText)
  const reconciled = reconcileObjectsToCreate({ objectsToCreate, manifest: frozenManifest, parsedPlan })
  if (!reconcileNeedsPersist(reconciled, objectsToCreate)) return objectsToCreate

  const transform = (current) => reconcileObjectsToCreate({ objectsToCreate: current, manifest: frozenManifest, parsedPlan })
  const updated = await updateObjectStatus(runDir, transform)
  const settled = updated ?? reconciled
  if (everyReferencedObjectDemoted(settled)) {
    await debugAppend(runDir, formatProblemEntry(nowIso(), MASS_DESCOPE_PROBLEM, MASS_DESCOPE_ACTION))
  }
  return settled
}
