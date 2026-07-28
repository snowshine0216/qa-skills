// I/O: append-merge persistence for scenario entries the frozen coverage manifest does
// not recognize as one of its browser execution units (fix A1, Task 2) — either an id
// absent from the manifest entirely, a later-duplicate occurrence collapsed by
// manifestReconcile.mjs's materializeProjection, or an on-disk result.json whose id the
// manifest does not own. Quarantining (never dropping) keeps every quarantined byte on
// disk, in one place, for a human to inspect.

import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { materializeProjection } from '../coverage-contract/manifestReconcile.mjs'

const QUARANTINE_FILENAME = 'quarantined_scenarios.json'
const DEFAULT_QUARANTINE_REASON = 'not_in_manifest'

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

/**
 * I/O: the materializeProjection → quarantine-if-any pattern repeated at three call
 * sites (coverage-contract/manifestPersist.mjs's freeze seam,
 * scenario-execution/executionScenarioRebuild.mjs's execution seam, reconciler.mjs's scenario fold) —
 * extracted into one shared helper. Materializes `scenarios` against `manifest`'s
 * browser units (optionally seeding missing entries from `knownStatuses`, the
 * skipped-unit seeding-fidelity fix), then persists any quarantined extras/duplicates
 * with a `reason` key folded onto every entry (quarantine-entry normalization, so the
 * file's shape is never ambiguous) — 'not_in_manifest' by default, overridable via
 * `reason`. Returns `{ scenarios, quarantined }`, exactly like materializeProjection.
 */
export async function materializeAndQuarantine({ runDir, manifest, scenarios, knownStatuses = null, reason = DEFAULT_QUARANTINE_REASON }) {
  const { scenarios: materialized, quarantined } = materializeProjection({ manifest, scenarios, knownStatuses })
  if (quarantined.length > 0) {
    await persistQuarantinedScenarios(runDir, quarantined.map((entry) => ({ ...entry, reason })))
  }
  return { scenarios: materialized, quarantined }
}
