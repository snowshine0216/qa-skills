import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { LIBRARY_ACCESS_HEADING } from '../test-plan/planAccess.mjs'
import { resolvePlanAccessContext } from '../test-plan/planAccessRuntime.mjs'
const canonicalProgressDirectory = (runDir) => join(runDir, 'test_progress')

// ── Shared context loader (init + validation MUST source identically) ───────

// I/O: OBJECTS_MISSING → null; every other objects-repository error (corrupt
// or ambiguous objects artifact) propagates — fail closed, never guess.
async function loadObjectsAggregateOrNull(runDir) {
  try {
    return await readObjectsManifest(runDir)
  } catch (error) {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  }
}

// I/O: the ONE loader initializeProgressStore, validateCanonicalProgress,
// AND the progress migrator (run-artifacts/migrateProgressArtifact.mjs —
// Task 18, the only reason this is exported) route through (Task 11
// hand-off: if init rendered the header with objects=null while validation
// recomputed with real objects, every run with prerequisites would fail
// header validation). Explicitly passed fields win (focused tests); absent
// fields load through the existing repositories.
export async function resolveValidationContext(runDir, explicit = {}) {
  const coverageManifest = explicit.coverageManifest !== undefined
    ? explicit.coverageManifest
    : await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const envInfo = explicit.envInfo !== undefined
    ? explicit.envInfo
    : await readJson(join(runDir, 'context', 'environment.json'), {})
  const objectsAggregate = explicit.objectsAggregate !== undefined
    ? explicit.objectsAggregate
    : await loadObjectsAggregateOrNull(runDir)
  const planAccess = explicit.planAccess !== undefined ? explicit.planAccess
    : await resolveStoredPlanAccess(runDir, envInfo, explicit.planAccessOptions)
  return { coverageManifest, envInfo, objectsAggregate, planAccess }
}

async function resolveStoredPlanAccess(runDir, envInfo, options) {
  const headerPath = join(canonicalProgressDirectory(runDir), 'header.md')
  const header = await readFile(headerPath, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  const enabled = envInfo.library_execution_policy === 'required-five-ai-admin-v1'
    || header.split('\n').includes(LIBRARY_ACCESS_HEADING)
  return enabled ? resolvePlanAccessContext(envInfo, options) : null
}
