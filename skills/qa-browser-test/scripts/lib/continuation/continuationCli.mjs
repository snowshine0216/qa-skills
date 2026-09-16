import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { parseEnvsJson } from '../pipeline/stageStateSeed.mjs'
import { writeTestObjectsSpawnManifest } from '../pipeline/testObjectDecisionsGate.mjs'
import { renderTestObjectManifestMd } from '../object-provisioning/testObjectManifestMd.mjs'
import { undeferEntries } from '../object-provisioning/scopeDeferral.mjs'
import { scenarioIdsForExpression } from '../scenario-execution/scopeScenarioIds.mjs'
import { collectContinuationContext } from './continuationCollect.mjs'
import { decideContinuation } from './continuationPreconditions.mjs'
import { applyContinuation } from './continuationApply.mjs'
import {
  carryForwardDecisions,
  deltaAliases as deltaAliasesOf,
  gateDelta,
  pendingMatchesManifest,
  rebuildScopedManifest,
  withRowDecisions,
} from './continuationManifestDelta.mjs'

function usageError(message) {
  console.error(message)
  process.exitCode = 1
}

function refuse(reason, detail) {
  console.error(`CONTINUATION_REFUSED (${reason}): ${detail}`)
  process.exitCode = 3
}

function unionScenarioIds(plan, scenarios) {
  return scenarioIdsForExpression({ expression: plan.scope.expression, scenarios })
}

function rebuildForPlan({ context, plan, now }) {
  const scenarioIds = unionScenarioIds(plan, context.scenarios)
  const aggregate = undeferEntries({
    aggregate: context.aggregate,
    scenarioIds,
    undeferredAt: now,
    segment: plan.segment.index,
  })
  return {
    scenarioIds,
    manifest: rebuildScopedManifest({
      aggregate,
      inventoryManifest: context.inventoryManifest,
      scenarios: context.scenarios,
      runId: context.task.run_id,
      generatedAt: now,
      scenarioIds,
      expression: plan.scope.expression,
    }),
  }
}

function freshPending(pending, manifest) {
  return pendingMatchesManifest(pending, manifest) ? pending : null
}

function gateForRebuild({ context, manifest, pending }) {
  const previous = pending?.decisions ?? context.decisionsJson
  const carried = carryForwardDecisions({
    previous, manifest, previousManifest: context.manifest,
  })
  const aliases = carried.deltaAliases.length > 0
    ? carried.deltaAliases
    : deltaAliasesOf(context.manifest, manifest)
  const gate = pending
    ? gateDelta({
      manifest, decisions: null, manifestMd: pending.manifestMd, deltaAliases: aliases,
    })
    : gateDelta({
      manifest, decisions: carried.decisions, manifestMd: null, deltaAliases: aliases,
    })
  return { gate, carried, aliases }
}

async function writeGateBlock({ runDir, manifest, carried, gate, expression, aliases }) {
  const pendingDir = join(runDir, 'continuation', 'pending')
  await mkdir(pendingDir, { recursive: true })
  const overlay = withRowDecisions(manifest, carried.decisions)
  await writeJsonAtomic(join(pendingDir, 'test_objects_manifest.json'), manifest)
  await writeFileAtomic(join(pendingDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(overlay))
  await writeJsonAtomic(join(pendingDir, 'test_objects_decisions.json'), carried.decisions)
  const spawnPath = await writeTestObjectsSpawnManifest({
    runDir,
    code: gate.code,
    unresolved: gate.unresolved,
    manifestMdPath: join(pendingDir, 'test_objects_manifest.md'),
    manifestJsonPath: join(pendingDir, 'test_objects_manifest.json'),
    decisionsPath: join(pendingDir, 'test_objects_decisions.json'),
    extra: { continuation: { expression, delta_aliases: aliases } },
  })
  console.log(`SPAWN_MANIFEST: ${spawnPath}`)
}

export async function runContinueCli(opts) {
  if (!opts?.scenarioFilter) {
    usageError('Error: --continue requires --scenario')
    return
  }
  const { envs, warning } = parseEnvsJson(process.env.QA_BROWSER_ENVS_JSON)
  if (warning) console.error(warning)
  const now = nowIso()
  const context = await collectContinuationContext({ runDir: opts.runDir, envs })
  const decided = decideContinuation(context, { expression: opts.scenarioFilter, now })
  if (decided.ok === false) return refuse(decided.reason, decided.detail)

  const generatedAt = context.manifest?.generated_at ?? now
  const { manifest } = rebuildForPlan({ context, plan: decided.plan, now: generatedAt })
  const pending = freshPending(context.pending, manifest)
  const { gate, carried, aliases } = gateForRebuild({ context, manifest, pending })
  if (gate.gate === 'blocked') {
    await writeGateBlock({
      runDir: opts.runDir, manifest, carried, gate, expression: opts.scenarioFilter, aliases,
    })
    return
  }

  const applied = await applyContinuation({
    runDir: opts.runDir,
    context,
    plan: { ...decided.plan, deltaAliases: aliases },
    manifest,
    decisions: gate.decisions,
    persist: gate.persist === true || context.decisionsJson != null || pending?.decisions != null,
    persistOperator: gate.persist === true,
    now,
    beginStrategyTestRun: opts.beginStrategyTestRun,
  })
  console.log(
    `CONTINUATION_OPENED segment=${decided.plan.segment.index} `
    + `added_units=${decided.plan.addedIds.length} `
    + `undeferred_clones=${applied.undeferredAliases.length}`,
  )
}
