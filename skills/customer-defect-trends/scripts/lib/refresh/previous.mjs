import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { listRecords, readRecord } from '../record/persist.mjs'
import { reconcileMembership } from './membership.mjs'
import { historyRoot, snapshotDir } from './store.mjs'

export function previousSnapshotRoot(outputRoot, current) {
  return current?.snapshotId ? snapshotDir(outputRoot, current.snapshotId) : outputRoot
}

export async function loadExistingRecord(root, key) {
  return await readRecord(root, key) ?? await readRecord(historyRoot(root), key)
}

export async function loadPreviousMembership(previousRoot) {
  const population = await readJson(join(previousRoot, 'population.json'), null)
  if (population) {
    return {
      previousActiveKeys: [...(population.activeKeys ?? [])],
      previousInactiveKeys: (population.inactive ?? []).map((row) => row.key),
    }
  }
  const records = await listRecords(previousRoot)
  return {
    previousActiveKeys: records.map((record) => record.key),
    previousInactiveKeys: [],
  }
}

export async function reconcileAgainstPrevious(previousRoot, currentKeys) {
  const previous = await loadPreviousMembership(previousRoot)
  return reconcileMembership({ ...previous, currentKeys })
}
