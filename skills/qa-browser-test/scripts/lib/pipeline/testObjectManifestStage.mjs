// Stage 2.7: build the human-reviewable test-object manifest before any
// browser work. Skip writes nothing (outputs are optional). Never writes
// test_objects_decisions.json — defaults stay in the manifest (R5 / XS-1).
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { nowIso, readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { legacyObjectsManifestFile, updateObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { applyExclusiveClones } from '../object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../object-provisioning/cloneSteps.mjs'
import { buildTestObjectManifest } from '../object-provisioning/testObjectManifest.mjs'
import { renderTestObjectManifestMd } from '../object-provisioning/testObjectManifestMd.mjs'
import {
  applyScopeToManifest,
  deferOutOfScopeEntries,
  deferredCloneAliases,
} from '../object-provisioning/scopeDeferral.mjs'
import { scenarioIdsForExpression } from '../scenario-execution/scopeScenarioIds.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { appendEvent } from '../unit-commit/eventsLogger.mjs'

const STAGE = 'test_objects_manifest'
const TERMINAL = new Set(['completed', 'skipped'])
const CANONICAL_DIRNAME = 'objects_to_create'

const isTerminal = (status) => TERMINAL.has(status)

export function shouldSkipForDownstreamProgress(task) {
  const stages = task.stages ?? {}
  if (isTerminal(stages.user_plan_approval?.status)) return true
  if (stages.object_creation?.status !== 'pending') return true
  return stages.execution?.status !== 'pending'
}

const finish = async (state, opts, extra) => {
  const { task, run } = await finishStageWithEvent(state.task, state.run, STAGE, {
    runDir: opts.runDir, ...extra,
  })
  return { ...state, task, run }
}

const skipStage = (state, opts, skipped_reason) =>
  finish(state, opts, { status: 'skipped', skipped_reason })

async function readPlanScenarios(runDir) {
  try {
    return parseQaPlan(await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).scenarios ?? []
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function writeManifestArtifacts(runDir, manifest) {
  await writeJsonAtomic(join(runDir, 'test_objects_manifest.json'), manifest)
  await writeFileAtomic(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
}

function cloneApplyArgs(aggregate, scenarios) {
  return { aggregate, scenarios, buildCreationSteps: buildCloneCreationSteps }
}

function isLegacyOnlyStore(runDir) {
  return existsSync(legacyObjectsManifestFile(runDir)) && !existsSync(join(runDir, CANONICAL_DIRNAME))
}

function applyClonesThenDefer(aggregate, scenarios, scenarioIds, deferredAt) {
  const minted = applyExclusiveClones(cloneApplyArgs(aggregate, scenarios)).aggregate
  const deferredAliases = deferredCloneAliases({ aggregate: minted, scenarioIds })
  return {
    aggregate: deferOutOfScopeEntries({ aggregate: minted, deferredAliases, deferredAt }),
    deferredAliases,
  }
}

const skippedCloneApply = (aggregate, warning) => ({ aggregate, warning, deferredAliases: [] })

async function emitClonesMinted(runDir, applied, changes, deferredAliases, deferredAt) {
  await appendEvent(runDir, {
    kind: 'exclusive_clones_minted',
    stage: STAGE,
    attempt: 1,
    id: sha256Bytes(canonicalLeanJson(applied)),
    minted: changes.minted,
    rewritten_bindings: changes.rewritten_bindings,
    deferred: deferredAliases,
    timestamp: deferredAt,
  })
}

async function applyClonesToStore({ runDir, aggregate, scenarios, scenarioIds, deferredAt }) {
  if (isLegacyOnlyStore(runDir)) {
    return skippedCloneApply(aggregate, {
      code: 'CLONE_APPLY_SKIPPED_LEGACY_LAYOUT',
      detail: 'clone application skipped because the objects store is a legacy objects_to_create.json',
    })
  }
  const { changes } = applyExclusiveClones(cloneApplyArgs(aggregate, scenarios))
  if (changes.minted.length === 0 && changes.rewritten_bindings === 0) {
    return skippedCloneApply(aggregate, null)
  }
  const applied = await updateObjectsManifest(runDir, (current) =>
    applyClonesThenDefer(current, scenarios, scenarioIds, deferredAt).aggregate)
  const deferredAliases = deferredCloneAliases({ aggregate: applied, scenarioIds })
  await emitClonesMinted(runDir, applied, changes, deferredAliases, deferredAt)
  return { aggregate: applied, warning: null, deferredAliases }
}

function scopedManifest({ store, inventoryManifest, scenarios, runId, scenarioIds, expression, warning }) {
  const manifest = applyScopeToManifest({
    manifest: buildTestObjectManifest({
      aggregate: store, inventoryManifest, scenarios, runId, generatedAt: new Date().toISOString(),
    }),
    scenarioIds,
    expression,
  })
  return warning ? { ...manifest, warnings: [warning, ...manifest.warnings] } : manifest
}

export async function runTestObjectManifest(state, opts) {
  if (isTerminal(state.task.stages?.[STAGE]?.status)) return state

  const started = await beginStageWithEvent(state.task, state.run, STAGE, { runDir: opts.runDir })
  const next = { ...state, task: started.task, run: started.run }
  if (shouldSkipForDownstreamProgress(next.task)) {
    return skipStage(next, opts, 'downstream_stage_started')
  }

  const aggregate = await readObjectsManifest(opts.runDir)
  if (aggregate === null) return skipStage(next, opts, 'objects_to_create not found')

  const scenarios = await readPlanScenarios(opts.runDir)
  const expression = next.task.flags?.scenario_filter ?? null
  const scenarioIds = scenarioIdsForExpression({ expression, scenarios })
  const deferredAt = nowIso()
  const { aggregate: store, warning, deferredAliases } = await applyClonesToStore({
    runDir: opts.runDir, aggregate, scenarios, scenarioIds, deferredAt,
  })
  const inventoryManifest = await readJson(join(opts.runDir, 'context', 'inventory_reuse_manifest.json'), null)
  const written = scopedManifest({
    store, inventoryManifest, scenarios, runId: next.task.run_id, scenarioIds, expression, warning,
  })
  await writeManifestArtifacts(opts.runDir, written)
  const { rows, unresolved, mutating } = written.summary
  return finish(next, opts, {
    status: 'completed',
    stageDetails: { rows, unresolved, mutating, deferred: deferredAliases.length },
  })
}
