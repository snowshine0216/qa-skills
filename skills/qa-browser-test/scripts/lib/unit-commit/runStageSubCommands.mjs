// Sub-command handlers for runStage.mjs CLI entry point.
// Each handler receives the parsed opts object and calls process.exit() on error.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { assertSafeUnitName, unitMetaPath, scenarioContainerDir, objectContainerDir } from './unitContainer.mjs'
import {
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_COMPONENT_STATUS_CONFLICT,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_EVIDENCE_INVALID,
} from '../object-provisioning/objectsErrors.mjs'

// Review follow-up (fix A4 review): commitUnit rejects a bad result.json BEFORE any write in
// all five of these cases — the legacy RESULT_INVALID (missing/invalid top-level status) and
// the four component-aware evidence codes atomicUnitCommit.mjs's checkComponentAwareResult can
// raise. Every one of them is an actionable, pre-write commit rejection and must map to the
// same exit 3 — a Set (not four near-identical `else if` branches) so a fifth future code is
// one line to add, not a forgotten conditional that silently falls through to the generic
// `throw err` below (exit 1, indistinguishable from an unhandled crash — exactly the gap this
// fixes; see runStageWriteObjectMeta.test.mjs).
const COMMIT_REJECTION_EXIT_3_CODES = new Set([
  'RESULT_INVALID',
  OBJECT_COMPONENT_EVIDENCE_INVALID,
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_STATUS_CONFLICT,
])

// Pure: a dispatch generation is a positive integer. Returns { ok:true, value } or
// { ok:false, reason }. Deliberately does NOT coerce (#374): the old `Number(x) || 1`
// mapped '0', '-1', 'abc' and absent alike onto attempt 1, which collapses every redispatch
// onto one idempotency key — so an exhausted retry budget looked untouched, and a scenario
// that never ran could look like it had run three times.
export function parseAttemptArg(raw, { flag = '--attempt' } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: false, reason: `${flag} is required and must be a positive integer` }
  }
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) {
    return { ok: false, reason: `${flag} must be a positive integer, got "${text}"` }
  }
  const value = Number.parseInt(text, 10)
  if (value < 1) return { ok: false, reason: `${flag} must be >= 1, got "${text}"` }
  return { ok: true, value }
}

// Effect boundary: resolve an attempt/generation flag or exit(2) with an actionable message.
// Absent + optional → 1. Present-but-malformed ALWAYS fails, required or not.
function resolveAttemptOrExit(raw, { flag, required, command }) {
  if (raw === undefined && !required) return 1
  const parsed = parseAttemptArg(raw, { flag })
  if (parsed.ok) return parsed.value
  console.error(`${command}: ${parsed.reason}.`)
  console.error(`  Pass the generation of the manifest you dispatched: ${flag} <request.generation>`)
  console.error(`  (read it from the manifest's requests[] entry — it is what charges the retry budget)`)
  return process.exit(2)
}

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
  const isObject = opts.stage === 'mark-object-dispatched'
  // Checklist 2 Task 6 follow-up (mirrors #374): a strategy-object retry now books a REAL,
  // strictly-increasing generation via objectCreationStage.mjs's objectGenerationFor (= prior object_start
  // count + 1) exactly like a scenario dispatch's attemptCount-derived generation — so it must
  // state --attempt explicitly too. Before this, --attempt was optional-default-1 for every
  // mark-object-dispatched call, so a retry's object_start silently defaulted to attempt 1 and
  // was deduped against the FIRST attempt (eventsLogger.mjs keys idempotency on
  // (kind, stage, attempt, id)) — the retry was never booked, and the 3-attempt exhaustion
  // budget could never actually exhaust. Standalone files (agentName
  // qa-standalone-file-creator, SKILL.md's two-step pattern) have no per-unit retry generation
  // and keep the optional default of 1.
  const isStandaloneFile = isObject && opts.subagent === 'qa-standalone-file-creator'
  const attemptRequired = !isStandaloneFile
  const attemptUsage = attemptRequired ? '--attempt <request.generation>' : '[--attempt N]'
  if (!opts.runDir || !opts.unitId) {
    console.error(`Usage: runStage.mjs ${opts.stage} <runDir> <unitId> --subagent <name> --manifest-path <path> ${attemptUsage}`)
    process.exit(1)
  }
  try {
    assertSafeUnitName(opts.unitId, isObject ? 'objectName' : 'scenarioId')
  } catch (err) {
    console.error(err.message)
    process.exit(2)
  }
  const attempt = resolveAttemptOrExit(opts.attempt ?? opts.generation, {
    flag: '--attempt', required: attemptRequired, command: opts.stage,
  })
  const { markUnitDispatched } = await import('./runStageMarkDispatched.mjs')
  await markUnitDispatched({
    runDir: opts.runDir,
    kind: isObject ? 'object' : 'scenario',
    unitId: opts.unitId,
    subagent: opts.subagent ?? '',
    manifestPath: opts.manifestPath ?? '',
    attempt,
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
  // Both flags stay optional here (absent → 1, the serial default), but a present-but-malformed
  // value now fails loudly rather than silently collapsing onto generation 1 (#374) — which
  // would promote the WRONG attempts/<gen>/result.json into the canonical container.
  const attempt = resolveAttemptOrExit(opts.attempt, { flag: '--attempt', required: false, command: opts.stage })
  const generation = resolveAttemptOrExit(opts.generation, { flag: '--generation', required: false, command: opts.stage })
  const { commitUnit } = await import('./atomicUnitCommit.mjs')
  try {
    await commitUnit({
      runDir: opts.runDir,
      kind: opts.stage === 'write-object-meta' ? 'object' : 'scenario',
      unitId: idArg,
      agentName: opts.agentName,
      agentRuntime: opts.agentRuntime,
      fallbackUsed: opts.fallbackUsed ?? false,
      attempt,
      // Plan-D parallel wiring: the orchestrator passes --generation/--parallel once lanes
      // activate (parallel iff lanes>1). Default 1/false → serial promote (unchanged).
      generation,
      parallel: opts.parallel ?? false,
    })
  } catch (err) {
    if (COMMIT_REJECTION_EXIT_3_CODES.has(err.code)) { console.error(err.message); process.exit(3) }
    throw err
  }
  console.log(`[meta] committed ${idArg} (${opts.stage === 'write-object-meta' ? 'object' : 'scenario'})`)
}

export async function handleWriteStandaloneUsage(opts) {
  if (!opts.runDir || !opts.fileId) {
    console.error('Usage: runStage.mjs write-standalone-usage <runDir> <fileId>')
    process.exit(1)
  }
  const { estimateUnitUsage } = await import('../run-reporting/usageEstimator.mjs')
  const { aggregateRunUsage } = await import('../run-reporting/runUsageAggregator.mjs')
  const { writeJsonAtomic } = await import('../../../../../lib/json-io.mjs')
  const { join } = await import('node:path')

  const model = process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'
  const sidecar = await estimateUnitUsage({ runDir: opts.runDir, kind: 'standalone', unitId: opts.fileId, model })

  // Usage sidecar lives alongside the data file: test-data/<fileId>.usage.json
  const usagePath = join(opts.runDir, 'test-data', `${opts.fileId}.usage.json`)
  await writeJsonAtomic(usagePath, sidecar)

  const usage = await aggregateRunUsage({ runDir: opts.runDir })
  await writeJsonAtomic(join(opts.runDir, 'run_usage.json'), usage.canonical)

  console.log(`[standalone-usage] wrote ${usagePath}`)
}
