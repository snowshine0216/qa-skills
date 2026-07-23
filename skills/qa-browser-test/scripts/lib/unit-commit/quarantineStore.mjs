// I/O: append-merge persistence for scenario entries the frozen coverage manifest does
// not recognize as one of its browser execution units (fix A1, Task 2) — either an id
// absent from the manifest entirely, a later-duplicate occurrence collapsed by
// manifestReconcile.mjs's materializeProjection, or an on-disk result.json whose id the
// manifest does not own. Quarantining (never dropping) keeps every quarantined byte on
// disk, in one place, for a human to inspect.

import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const QUARANTINE_FILENAME = 'quarantined_scenarios.json'

// Pure: the on-disk path a run's quarantine file lives at.
export function quarantinedScenariosPath(runDir) {
  return join(runDir, QUARANTINE_FILENAME)
}

/**
 * I/O: merge `entries` into the existing quarantine file (if any), keyed by `id` — a
 * later entry for the same id replaces the earlier one (most-recent evidence wins);
 * every other pre-existing entry is preserved untouched. Writes atomically. A no-op
 * (creates no file) when `entries` is empty or absent — reconcile running with nothing
 * to quarantine must never conjure an empty file into existence.
 */
export async function persistQuarantinedScenarios(runDir, entries) {
  if (!entries || entries.length === 0) return
  const path = quarantinedScenariosPath(runDir)
  const existing = await readJson(path, [])
  const byId = new Map((existing || []).map((entry) => [entry.id, entry]))
  for (const entry of entries) byId.set(entry.id, entry)
  await writeJsonAtomic(path, [...byId.values()])
}
