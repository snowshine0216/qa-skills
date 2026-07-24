// I/O: the RUN-scoped fail-closed v2 manifest guard (final-review finding 2). The
// pure signal/validity primitives live in coverage-contract/v2ManifestGuard.mjs; this
// module owns the one read-from-disk wrapper every unit-commit call site shares, so
// none of them re-derives "does this run carry a v2 identity" differently.
//
// The distinction that matters: a v2-shaped `unitId` is only ONE of the run's v2
// identity signals, and object commits never carry it — an object unit id is an object
// or page name by construction. Deriving the signal from the RUN instead (task.json's
// tracked scenario ids plus the ids of on-disk scenarios/<id>/result.json) is what
// makes the guard cover object commits, which previously mutated the objects manifest
// and events.jsonl before reconcileFromDisk's own guard finally fired.
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { isV2UnitId } from '../coverage-contract/executionUnitId.mjs'
import { assertManifestReadable, hasDeclaredV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'

const MANIFEST_FILE = 'coverage_execution_manifest.json'

/**
 * I/O: every scenario identity this run already tracks — task.json's `scenarios[]`
 * ids plus the ids of on-disk `scenarios/<id>/result.json`. A scenario container with
 * no result.json yet is NOT counted: a dispatched-but-unfinished unit is not yet an
 * identity the run has committed to (this mirrors reconciler.mjs's own guard input
 * exactly, so the two call sites can never disagree about what "v2 run" means).
 */
export async function readRunScenarioIds(runDir) {
  const task = await readJson(join(runDir, 'task.json'), null).catch(() => null)
  const taskIds = (task?.scenarios || []).map((scenario) => scenario?.id)
  const dirs = await readdir(join(runDir, 'scenarios')).catch(() => [])
  const resultIds = dirs.filter((id) => existsSync(join(runDir, 'scenarios', id, 'result.json')))
  return [...taskIds, ...resultIds]
}

// I/O: a v2-shaped unitId settles it on its own — the run read is only paid for when
// the unit id alone cannot answer (every object commit, and every v1-shaped scenario id).
async function hasRunV2Signal(runDir, unitId, scenarioIds) {
  if (isV2UnitId(unitId)) return true
  const ids = scenarioIds ?? await readRunScenarioIds(runDir)
  return hasDeclaredV2Signal({ scenarioIds: ids })
}

/**
 * I/O: throw a typed `V2_MANIFEST_REQUIRED` error when this run carries a v2 identity
 * — a v2-shaped `unitId`, or any v2-shaped id already tracked by the run — but
 * `coverage_execution_manifest.json` is missing, unreadable, or not a valid frozen v2
 * manifest. No-op otherwise.
 *
 * `scenarioIds` lets a caller that has ALREADY listed the run's scenario identities
 * (reconciler.mjs) pass them in rather than paying for the same reads twice; omit it
 * and they are read from disk. `.catch(() => null)` normalizes a corrupt-JSON manifest
 * to "unreadable", same as every other guard call site.
 */
export async function assertRunV2Manifest(runDir, { unitId = null, scenarioIds = null } = {}) {
  if (!await hasRunV2Signal(runDir, unitId, scenarioIds)) return
  const manifest = await readJson(join(runDir, MANIFEST_FILE), null).catch(() => null)
  const hint = unitId === null ? `runDir=${runDir}` : `runDir=${runDir} unitId=${unitId}`
  assertManifestReadable({ signal: true, manifest, hint })
}
