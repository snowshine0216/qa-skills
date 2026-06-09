import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../lib/json-io.mjs'
import { resolveRepoRoot } from './repoRoot.mjs'
import { appendObjectEndEvent, appendScenarioEndEvent } from './eventsLogger.mjs'
import { objectContainerDir, scenarioContainerDir, unitMetaPath, unitResultPath } from './unitContainer.mjs'
import { readObjectsManifest, writeObjectsManifest, updateEntryStatus, isValidStatus } from './objectsManifest.mjs'
import { normalizeTiming } from './normalizeTiming.mjs'
import { reconcileFromDisk } from './reconciler.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { aggregateRunUsage } from './runUsageAggregator.mjs'
import { estimateUnitUsage } from './usageEstimator.mjs'
import { runFindingsSync } from './findingsSyncRunner.mjs'
import { countFindings, readFindingsBeforeCache } from './findingsTracker.mjs'

export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt = 1 }) {
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })

  const result = await readJson(unitResultPath(containerDir), null)
  const SCENARIO_STATUSES = ['pass', 'fail', 'blocked']
  const isResultValid = result && (
    kind === 'object'
      ? isValidStatus(result.status)
      : SCENARIO_STATUSES.includes(result.status)
  )
  if (!isResultValid) {
    const err = new Error(`RESULT_INVALID: ${unitResultPath(containerDir)} missing required status`)
    err.code = 'RESULT_INVALID'
    throw err
  }

  if (kind === 'object') {
    let manifest = await readObjectsManifest(runDir)
    if (manifest) {
      manifest = updateEntryStatus(manifest, unitId, {
        status: result.status,
        errors: result.errors || [],
        result_path: `objects/${unitId}/result.json`,
        last_attempt_at: result.completed_at ?? nowIso(),
        attempts: attempt,
      })
      await writeObjectsManifest(runDir, manifest)
    }
  }

  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  let findingsBefore = 0
  let findingsAfter = 0
  let findingsSynced = []
  if (stRunDir) {
    findingsBefore = await readFindingsBeforeCache(containerDir)
    findingsAfter = await countFindings(stRunDir)
    if (findingsAfter > findingsBefore) {
      try {
        const sync = runFindingsSync({ strategyTestRunDir: stRunDir, repoRoot: resolveRepoRoot() })
        if (!sync.ok) {
          console.warn(`[atomicUnitCommit] findings sync failed for ${unitId}:`, sync.error)
        }
        findingsSynced = sync.syncedFiles
      } catch (e) {
        console.warn(`[atomicUnitCommit] findings sync threw for ${unitId}:`, e.message)
      }
    }
  }

  if (kind === 'object' && findingsSynced.length > 0) {
    let manifest = await readObjectsManifest(runDir)
    if (manifest) {
      manifest = updateEntryStatus(manifest, unitId, { findings_synced_files: findingsSynced })
      await writeObjectsManifest(runDir, manifest)
    }
  }

  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectEndEvent(runDir, { stage: 'object_creation', attempt, object_name: unitId, status: result.status, timestamp: ts })
  } else {
    await appendScenarioEndEvent(runDir, { stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp: ts })
  }

  const { moved: screenshots_count } = await auditScreenshots(runDir, { kind, name: unitId })
  await reconcileFromDisk(runDir)

  const priorMeta = await readJson(unitMetaPath(containerDir), null)
  const timing = normalizeTiming({
    startedAt: result.started_at ?? null,
    completedAt: result.completed_at ?? null,
    priorStartedAt: priorMeta?.started_at ?? null,
  })

  const meta = {
    [kind === 'object' ? 'object_name' : 'scenario_id']: unitId,
    agent_name: agentName ?? (kind === 'object' ? 'qa-object-creator' : 'qa-scenario-executor'),
    agent_runtime: agentRuntime ?? 'claude',
    fallback_used: fallbackUsed,
    attempt,
    started_at: timing.started_at,
    completed_at: timing.completed_at,
    timing_anomaly: timing.timing_anomaly,
    findings_before: findingsBefore,
    findings_after: findingsAfter,
    findings_captured: Math.max(0, findingsAfter - findingsBefore),
    findings_synced_files: findingsSynced,
    nothing_durable: result.nothing_durable ?? false,
    screenshots_count,
    result_path: kind === 'object' ? `objects/${unitId}/result.json` : `scenarios/${unitId}/result.json`,
    usage_path: kind === 'object' ? `objects/${unitId}/usage.json` : `scenarios/${unitId}/usage.json`,
    written_at: nowIso(),
  }
  await writeJsonAtomic(unitMetaPath(containerDir), meta)

  const detectedModel = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  const unitUsagePath = join(runDir, meta.usage_path)
  const sidecar = estimateUnitUsage({ runDir, kind, unitId, model: detectedModel })
  await writeJsonAtomic(unitUsagePath, sidecar)

  const usage = await aggregateRunUsage({ runDir })
  await writeJsonAtomic(join(runDir, 'run_usage.json'), usage.canonical)

  return { meta, findingsSynced }
}
