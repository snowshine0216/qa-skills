import { resolveCheckpointContext } from '../checkpointContext.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../../lib/canonical-json.mjs'
import { stageProgressReplacement } from '../progressStore.mjs'
import { materializeProgressSnapshot } from '../progressRepository.mjs'
import { validateProjection } from '../../coverage-contract/coverageValidator.mjs'
import { validateExecutionScope } from '../../scenario-execution/executionScope.mjs'
import { renderUnitScaffold } from '../../test-plan/progressScaffold.mjs'
import { restoreAnchors } from './mechanics.mjs'
import { readCanonicalInputs, optionalBytes, parseJson } from './inputs.mjs'
import { rebuildContract } from './contract.mjs'
import { syncPolicy } from './policy.mjs'
import { adoptCheckBindings, adoptedExclusions, validatePacketCoverage } from './adoption.mjs'
import { rebuildScope } from './scope.mjs'
import { invalidateStaleArtifacts } from './invalidation.mjs'
import { digest, jsonBytes, reject } from './diagnostics.mjs'

async function buildShards(runDir, structural, contract, adoption) {
  const entries = await Promise.all(structural.descriptor.shards.map(async (shard) => {
    const path = `test_progress/shards/${shard.file}`
    const original = await readFile(join(runDir, path))
    const restored = restoreAnchors(original, shard.unit_ids, contract.manifest)
    const bytes = adoptCheckBindings(restored.bytes, shard.file, adoption, contract.manifest)
    return { ...shard, path, original, bytes, anchors: restored.anchors }
  }))
  const allBindings = adoption?.packet.check_bindings ?? []
  if (allBindings.some((row) => !entries.some((shard) => shard.file === row.shard_file && shard.unit_ids.includes(row.unit_id)))
    || new Set(allBindings.map((row) => row.check_id)).size !== allBindings.length) reject('SYNC_CHECK_BINDING_INVALID')
  return entries
}

function contractReplacements(current, contract, scope) {
  return {
    ...(current.source.equals(contract.source) ? {} : { 'context/qa_plan_input.md': contract.source }),
    ...(canonicalLeanJson(current.manifest) === canonicalLeanJson(contract.manifest) ? {} : { 'coverage_execution_manifest.json': Buffer.from(jsonBytes(contract.manifest)) }),
    ...(canonicalLeanJson(current.envInfo) === canonicalLeanJson(contract.envInfo) ? {} : { 'context/environment.json': Buffer.from(jsonBytes(contract.envInfo)) }),
    ...(scope ? { 'execution_scope.json': Buffer.from(jsonBytes(scope)) } : {}),
  }
}

export function enrichParityError(error, shards, manifest) {
  const shard = shards.find((entry) => entry.unit_ids.includes(error.unitId))
  if (!shard) throw error
  const unit = manifest.execution_units.find((entry) => entry.id === error.unitId)
  const fresh = renderUnitScaffold(unit, manifest)
  const lines = shard.bytes.toString('utf8').split(/\r\n|\r|\n/)
  const offset = lines.findIndex((line) => line === `<!-- unit: ${unit.id} -->`)
  const next = lines.findIndex((line, i) => i > offset && line.startsWith('<!-- unit:'))
  const candidateLines = lines.slice(offset, next < 0 ? undefined : next)
  const mismatch = candidateLines.findIndex((line) => /^- \[.\]/.test(line) && !fresh.includes(line.replace(/^- \[.\]/, '- [ ]')))
  const lineNumber = offset + (mismatch < 0 ? 1 : mismatch) + 1
  throw Object.assign(new Error(error.message, { cause: error }), { ...error, name: error.name, shardFile: shard.file, lineNumber, sha256: digest(lines[lineNumber - 1]), violationKind: error.violations?.[0]?.kind })
}

export async function prepareCandidate(runDir, tempDir, { current, task, adoption, captured, options }) {
  const structural = await readCanonicalInputs(runDir, current.manifest)
  const policy = syncPolicy(current.envInfo, structural.headerBytes, options)
  const contract = rebuildContract(current, adoption, policy.envInfo, policy.upgrade)
  if (contract.objectsChanged && !captured['objects_to_create/']) reject('SYNC_OBJECTS_MIGRATION_REQUIRED')
  const shards = await buildShards(runDir, structural, contract, adoption)
  const checkpoint = await resolveCheckpointContext(runDir, { checkpointPresentation: structural.checkpointPresentation, sourcePlanBytes: contract.source.toString('utf8'), parsedPlan: contract.parsedPlan }, contract.manifest)
  const context = { coverageManifest: contract.manifest, envInfo: contract.envInfo, objectsAggregate: contract.objects, planAccess: policy.planAccess, ...checkpoint }
  const stagedDirectory = join(tempDir, 'test_progress')
  const progress = await stageProgressReplacement(stagedDirectory, { ...structural, shards }, context)
    .catch((error) => enrichParityError(error, shards, contract.manifest))
  const gate = validateProjection(contract.manifest, progress.parsed, contract.parsedPlan, context)
  if (!gate.ok) reject('SYNC_COVERAGE_INVALID')
  const snapshot = await materializeProgressSnapshot(tempDir, context)
  const snapshotBytes = await optionalBytes(join(runDir, 'derived', `test_progress.${snapshot.sha256}.md`))
  if (snapshotBytes && digest(snapshotBytes) !== snapshot.sha256) reject('SYNC_SNAPSHOT_CORRUPT')
  const previousScope = parseJson(await optionalBytes(join(runDir, 'execution_scope.json')))
  if (previousScope) validateExecutionScope(previousScope, { candidates: current.manifest.execution_units.filter((unit) => unit.kind === 'browser'), sourceDigest: current.manifest.content_hash })
  const excluded = adoptedExclusions(shards, adoption, contract.manifest)
  const scoped = rebuildScope({ contract, previousScope, excluded, task, progress, rebuild: !!adoption || policy.upgrade })
  const invalidated = await invalidateStaleArtifacts(runDir, { progress, contract, snapshot, task: scoped.task })
  const nextTask = invalidated.task.stages.test_plan?.status === 'completed' ? invalidated.task : { ...invalidated.task,
    stages: { ...invalidated.task.stages, test_plan: { ...invalidated.task.stages.test_plan, status: 'completed' } } }
  const replacements = { ...contractReplacements(current, contract, scoped.scope), ...invalidated.replacements,
    ...(canonicalLeanJson(task) === canonicalLeanJson(nextTask) ? {} : { 'task.json': Buffer.from(jsonBytes(nextTask)) }) }
  const progressChanged = shards.some((shard) => !shard.original.equals(shard.bytes)) || structural.sidecars.length > 0
  const paths = [...Object.keys(replacements), ...shards.filter((s) => !s.original.equals(s.bytes)).map((s) => s.path), ...structural.sidecars, ...invalidated.archive]
  if (contract.objectsChanged) paths.push(...Object.keys(captured).filter((path) => path.startsWith('objects_to_create/') && !path.endsWith('/')))
  validatePacketCoverage(adoption, paths, captured)
  return { contract, context, progress, snapshot, stagedDirectory, replacements, progressChanged, adoption,
    archive: invalidated.archive, changed: paths.length > 0 || !snapshotBytes, captured,
    counts: { anchors: shards.reduce((total, shard) => total + shard.anchors, 0), sidecars: structural.sidecars.length,
      units: contract.manifest.expected_counts.browser_units, checks: contract.manifest.expected_counts.checks,
      stale_reviews: invalidated.staleReviews, stale_approvals: invalidated.staleApprovals } }
}
