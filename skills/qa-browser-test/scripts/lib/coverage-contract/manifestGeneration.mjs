// skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs
// Slice 5 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated four functions
// here verbatim from runStage.mjs: isCoverageContractV2, resolveExecutionContractForRun,
// generateCoverageExecutionManifest, and assertManifestNotStale. Two have since moved
// on again, under the qa-browser-test size ratchet — resolveExecutionContractForRun to
// manifestV3Dispatch.mjs (re-exported below, so importers are unaffected) and
// assertManifestNotStale to manifestStaleGuard.mjs. What stays here is the v1/v2
// classification and the Stage-2 -> Stage-3 boundary driver that orders the guards.

import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { resolveV3ManifestOutcome } from './manifestV3Dispatch.mjs'
import {
  assertNoFrozenV2Manifest, assertFixtureCoverageComplete, assertResumeRederivationMatches,
} from './manifestResumeGuards.mjs'
import { freezeAndPersistManifest } from './manifestPersist.mjs'

// resolveExecutionContractForRun's implementation moved to manifestV3Dispatch.mjs with
// the rest of the v3 rollout gate. Re-exported here because it is part of this module's
// established public surface: two suites import it from this path.
export { resolveExecutionContractForRun } from './manifestV3Dispatch.mjs'

// Pure: v2 activates whenever the source plan itself declares at least one Iterates:
// member — independent of whether Stage 2 bindings exist yet (that is a completeness
// question for validateFixtureCoverage to answer, loudly, not a v1/v2 classification
// question to answer silently).
export function isCoverageContractV2(parsedPlan) {
  return (parsedPlan?.scenarios || []).some((s) => (s.iterates || []).length > 0)
}

// I/O: generate + freeze + write coverage_execution_manifest.json for a v2 run.
// Returns the frozen manifest, or null when the run is v1 (no file written). When a
// manifest already exists on disk, returns it verbatim IF a fresh re-derivation from
// current inputs hashes identically (normal resume) — throws otherwise (stale resume,
// see manifestStaleGuard.mjs). Throws when Stage 2's fixture coverage is incomplete —
// ADR 0024 decision 3: Stage 3 cannot proceed until every declared Iterates: value has
// an exact fixture binding. Under coverage-contract v3's `enforce` mode a validated
// sidecar owns the manifest outright and none of the legacy path below runs at all.
//
// The order of the guards below is itself behavior, characterized by
// test/coverage-contract/manifestGenerationOrdering.test.mjs.
export async function generateCoverageExecutionManifest(runDir, env = process.env) {
  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  if (!existsSync(qaPlanPath)) return null
  const manifestPath = join(runDir, 'coverage_execution_manifest.json')

  const v3 = await resolveV3ManifestOutcome(runDir, env, manifestPath)
  if (v3) return v3.manifest

  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const existing = await readJson(manifestPath, null)
  if (!isCoverageContractV2(parsedPlan)) {
    assertNoFrozenV2Manifest(existing)
    return null
  }

  const objectsToCreate = await readObjectsManifest(runDir)
  assertFixtureCoverageComplete(parsedPlan, objectsToCreate)

  const envBuildIdentity = await readJson(join(runDir, 'context', 'environment.json'), {})
  const policy = await readJson(join(runDir, 'coverage_policy.json'), {})
  const buildArgs = { parsedPlan, objectsToCreate, envBuildIdentity, policy, contractVersion: 2 }

  if (existing) {
    assertResumeRederivationMatches(existing, buildArgs)
    return existing
  }
  return freezeAndPersistManifest(runDir, manifestPath, buildArgs)
}
