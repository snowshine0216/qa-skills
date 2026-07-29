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
import { join } from 'node:path'
import { readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { listUnitDirNames } from './unitContainer.mjs'
import { isV2UnitId } from '../coverage-contract/executionUnitId.mjs'
import { assertManifestReadable, hasDeclaredV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'

const MANIFEST_FILE = 'coverage_execution_manifest.json'

// I/O: the run's tracked identities AND whether task.json could be read at all.
// The second half is not incidental — see hasRunV2Signal.
async function readRunIdentity(runDir) {
  const { value: task, failure: taskFailure } = await readJsonOrFailure(join(runDir, 'task.json'), null)
  const taskIds = (task?.scenarios || []).map((scenario) => scenario?.id)
  const dirs = await listUnitDirNames(runDir)
  const resultIds = dirs.filter((id) => existsSync(join(runDir, 'scenarios', id, 'result.json')))
  return { ids: [...taskIds, ...resultIds], taskFailure }
}

/**
 * I/O: every scenario identity this run already tracks — task.json's `scenarios[]`
 * ids plus the ids of on-disk `scenarios/<id>/result.json`. A scenario container with
 * no result.json yet is NOT counted: a dispatched-but-unfinished unit is not yet an
 * identity the run has committed to (this mirrors reconciler.mjs's own guard input
 * exactly, so the two call sites can never disagree about what "v2 run" means).
 *
 * An unreadable task.json degrades to the on-disk ids alone, which is the right
 * answer for a caller that wants identities. It is NOT the right answer for the
 * guard — see hasRunV2Signal, which reads the failure too.
 */
export async function readRunScenarioIds(runDir) {
  return (await readRunIdentity(runDir)).ids
}

// I/O: a v2-shaped unitId settles it on its own — the run read is only paid for when
// the unit id alone cannot answer (every object commit, and every v1-shaped scenario id).
//
// A task.json that is PRESENT AND UNREADABLE counts as a signal. This module is
// fail-closed by contract, and a file nobody could parse is not evidence of a v1
// run — it is the absence of evidence in either direction. Swallowing it into
// "no v2 ids found" waved the run straight past the guard, and it did so on
// exactly the runs whose state was already damaged. ABSENT stays v1: a run that
// never wrote task.json declares no identity to protect.
async function hasRunV2Signal(runDir, unitId, scenarioIds) {
  if (isV2UnitId(unitId)) return { signal: true, taskFailure: null }
  if (scenarioIds) return { signal: hasDeclaredV2Signal({ scenarioIds }), taskFailure: null }

  const { ids, taskFailure } = await readRunIdentity(runDir)
  return { signal: hasDeclaredV2Signal({ scenarioIds: ids }) || taskFailure !== null, taskFailure }
}

/**
 * I/O: throw a typed `V2_MANIFEST_REQUIRED` error when this run carries a v2 identity
 * — a v2-shaped `unitId`, or any v2-shaped id already tracked by the run — but
 * `coverage_execution_manifest.json` is missing, unreadable, or not a valid frozen v2
 * manifest. No-op otherwise.
 *
 * `scenarioIds` lets a caller that has ALREADY listed the run's scenario identities
 * (reconciler.mjs) pass them in rather than paying for the same reads twice; omit it
 * and they are read from disk.
 *
 * A corrupt manifest still normalizes to "unreadable" — that decision is
 * unchanged — but the REASON now reaches the error. `.catch(() => null)` threw
 * away the path, the byte count and empty-vs-truncated, so the one message an
 * operator sees named three possible causes and distinguished none of them.
 */
export async function assertRunV2Manifest(runDir, { unitId = null, scenarioIds = null } = {}) {
  const { signal, taskFailure } = await hasRunV2Signal(runDir, unitId, scenarioIds)
  if (!signal) return

  const { value: manifest, failure } = await readJsonOrFailure(join(runDir, MANIFEST_FILE), null)
  // The task-failure note goes in the HINT, not in `readFailure`: `readFailure`
  // is the manifest's own reason, and the note is why the guard fired at all.
  // Without it the message asserts "this run carries a v2 identity" when what
  // actually happened is that it could not be ruled out.
  const hint = [
    `runDir=${runDir}`,
    unitId === null ? null : `unitId=${unitId}`,
    taskFailure && `task.json could not be read (${taskFailure}), so a v2 identity could not be ruled out `
      + '— this guard fails closed',
  ].filter(Boolean).join(' ')

  assertManifestReadable({ signal: true, manifest, hint, readFailure: failure })
}
