// skills/qa-browser-test/scripts/lib/progress-tracking/legacyProgressInit.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns creating the LEGACY v1 progress
// document when Stage 6 finds none — a legacy-only path: a canonical (sharded)
// run's progress store is never created here, because initialization is the
// planning stage's job and the single-writer repository (mutateProgressUnit) is
// the only sanctioned mutator once it exists.
import { fileExists } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { isObjectEntryReady } from '../coverage-contract/unitScheduling.mjs'
import { initProgressFile } from './progressTracker.mjs'
import { resolveProgressPath } from './progressRead.mjs'

/**
 * Pure: the prerequisite block the v1 progress header renders — the standalone
 * files and platform objects this run depends on, plus the summary
 * `dependencyType` describing which of the two kinds are present.
 */
export function buildPrerequisites(objectsToCreate) {
  const standalone = (objectsToCreate?.standalone_files || []).map((f) => ({
    object_name: f.name,
    file_extension: f.name.includes('.') ? '.' + f.name.split('.').pop() : '',
    ready: isObjectEntryReady(f),
  }))
  const platform = (objectsToCreate?.strategy_objects || []).map((o) => ({
    object_name: o.name,
    object_type: o.object_type,
    ready: isObjectEntryReady(o),
    save_location: o.target_location,
  }))
  const dependencyType = standalone.length > 0 && platform.length > 0
    ? 'files_and_objects'
    : standalone.length > 0 ? 'files_only'
    : platform.length > 0 ? 'objects_only'
    : 'none'
  return { standalone, platform, dependencyType }
}

/**
 * I/O: create the v1 progress document if this run has one and it is missing.
 * Independent of which scenarios dispatch this round.
 *
 * Task 17 obligation 1 (inverted-guard fix): `progressPath` is undefined exactly when
 * readProgress succeeded with the sharded (canonical) format — resolveProgressPath's own
 * doc comment — which is the COMMON case for any v2 run by the time Stage 6 runs
 * (progressPlanningStage's Stage 3 always calls initializeProgressStore first). Without
 * the `progressPath &&` guard, `fileExists(undefined)` silently resolves false and this
 * used to call `initProgressFile(undefined, ...)` on EVERY canonical run — a raw
 * TypeError, not a domain error.
 */
export async function initLegacyProgressFileIfMissing({ runDir, issueKey, envInfo, scenarios }) {
  const progressPath = await resolveProgressPath(runDir)
  if (!progressPath || await fileExists(progressPath)) return

  const objectsToCreate = await readObjectsManifest(runDir)
  const { standalone, platform, dependencyType } = buildPrerequisites(objectsToCreate)
  await initProgressFile(progressPath, {
    envInfo,
    issueKey,
    dependencyType,
    prerequisites: { standalone, platform },
    scenarios,
  })
}
