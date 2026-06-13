// Sub-command handlers for runStage.mjs CLI entry point.
// Each handler receives the parsed opts object and calls process.exit() on error.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../lib/json-io.mjs'
import { assertSafeUnitName, unitMetaPath, scenarioContainerDir, objectContainerDir } from './unitContainer.mjs'

export async function handleUpdateMeta(opts) {
  if (!opts.runDir || !opts.metaId) {
    console.error('Usage: runStage.mjs update-meta <runDir> <id-or-name> --nothing-durable <true|false>')
    process.exit(1)
  }
  assertSafeUnitName(opts.metaId, 'metaId')
  const candidates = [
    unitMetaPath(scenarioContainerDir(opts.runDir, opts.metaId)),
    unitMetaPath(objectContainerDir(opts.runDir, opts.metaId)),
    join(opts.runDir, `scenario_meta_${opts.metaId}.json`),
    join(opts.runDir, `object_meta_${opts.metaId}.json`),
  ]
  let metaFilePath = null
  for (const c of candidates) {
    if (existsSync(c)) { metaFilePath = c; break }
  }
  if (!metaFilePath) {
    console.error(`update-meta: no matching meta file for ${opts.metaId} (looked in scenarios/<id>/meta.json, objects/<id>/meta.json, and legacy root-level paths)`)
    process.exit(2)
  }
  const current = await readJson(metaFilePath, {})
  const next = opts.nothingDurable !== undefined
    ? { ...current, nothing_durable: opts.nothingDurable }
    : current
  await writeJson(metaFilePath, next)
  console.log(`[meta] Updated ${metaFilePath}`)
}

export async function handleReconcile(opts) {
  if (!opts.runDir) {
    console.error('Usage: runStage.mjs reconcile <runDir>')
    process.exit(1)
  }
  const { reconcileFromDisk } = await import('./reconciler.mjs')
  try {
    await reconcileFromDisk(opts.runDir)
  } catch (err) {
    if (/^LEGACY_LAYOUT/.test(err.message)) {
      console.error(err.message)
      process.exit(2)
    }
    throw err
  }
  console.log(`[reconcile] reconciled ${opts.runDir}`)
}

export async function handleMarkDispatched(opts) {
  if (!opts.runDir || !opts.unitId) {
    console.error(`Usage: runStage.mjs ${opts.stage} <runDir> <unitId> --subagent <name> --manifest-path <path> [--attempt N]`)
    process.exit(1)
  }
  try {
    assertSafeUnitName(opts.unitId, opts.stage === 'mark-object-dispatched' ? 'objectName' : 'scenarioId')
  } catch (err) {
    console.error(err.message)
    process.exit(2)
  }
  const { markUnitDispatched } = await import('./runStageMarkDispatched.mjs')
  await markUnitDispatched({
    runDir: opts.runDir,
    kind: opts.stage === 'mark-object-dispatched' ? 'object' : 'scenario',
    unitId: opts.unitId,
    subagent: opts.subagent ?? '',
    manifestPath: opts.manifestPath ?? '',
    attempt: opts.attempt ?? 1,
  })
}

export async function handleCommitUnit(opts) {
  const idArg = opts.stage === 'write-object-meta' ? opts.objectName : opts.scenarioId
  const usageMsg = opts.stage === 'write-object-meta'
    ? 'Usage: runStage.mjs write-object-meta <runDir> <objectName> [--agent-name X] [--agent-runtime claude] [--fallback-used true|false] [--attempt N] [--generation N] [--parallel true|false]'
    : 'Usage: runStage.mjs write-meta <runDir> <scenarioId> [--agent-name X] [--agent-runtime claude] [--fallback-used true|false] [--attempt N] [--generation N] [--parallel true|false]'
  if (!opts.runDir || !idArg) { console.error(usageMsg); process.exit(1) }
  try {
    assertSafeUnitName(idArg, opts.stage === 'write-object-meta' ? 'objectName' : 'scenarioId')
  } catch (err) { console.error(err.message); process.exit(2) }
  const { commitUnit } = await import('./atomicUnitCommit.mjs')
  try {
    await commitUnit({
      runDir: opts.runDir,
      kind: opts.stage === 'write-object-meta' ? 'object' : 'scenario',
      unitId: idArg,
      agentName: opts.agentName,
      agentRuntime: opts.agentRuntime,
      fallbackUsed: opts.fallbackUsed ?? false,
      attempt: opts.attempt ?? 1,
      // Plan-D parallel wiring: the orchestrator passes --generation/--parallel once lanes
      // activate (parallel iff lanes>1). Default 1/false → serial promote (unchanged).
      generation: opts.generation ?? 1,
      parallel: opts.parallel ?? false,
    })
  } catch (err) {
    if (err.code === 'RESULT_INVALID') { console.error(err.message); process.exit(3) }
    throw err
  }
  console.log(`[meta] committed ${idArg} (${opts.stage === 'write-object-meta' ? 'object' : 'scenario'})`)
}

export async function handleWriteStandaloneUsage(opts) {
  if (!opts.runDir || !opts.fileId) {
    console.error('Usage: runStage.mjs write-standalone-usage <runDir> <fileId>')
    process.exit(1)
  }
  const { estimateUnitUsage } = await import('./usageEstimator.mjs')
  const { aggregateRunUsage } = await import('./runUsageAggregator.mjs')
  const { writeJsonAtomic } = await import('../../../../lib/json-io.mjs')
  const { join } = await import('node:path')

  const model = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  const sidecar = estimateUnitUsage({ runDir: opts.runDir, kind: 'standalone', unitId: opts.fileId, model })

  // Usage sidecar lives alongside the data file: test-data/<fileId>.usage.json
  const usagePath = join(opts.runDir, 'test-data', `${opts.fileId}.usage.json`)
  await writeJsonAtomic(usagePath, sidecar)

  const usage = await aggregateRunUsage({ runDir: opts.runDir })
  await writeJsonAtomic(join(opts.runDir, 'run_usage.json'), usage.canonical)

  console.log(`[standalone-usage] wrote ${usagePath}`)
}
