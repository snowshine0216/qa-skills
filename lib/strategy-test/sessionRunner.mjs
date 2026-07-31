// lib/strategy-test/sessionRunner.mjs
import { appendFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { validateRunId, resolveRunDir } from './runnerPaths.mjs'
import {
  seedRunState,
  readRunState,
  STATUSES,
  appendClosedStage,
  hashFile,
  hashString,
  updateCheckpoint,
  writeRunState,
} from './runStateStore.mjs'
import { seedRunUsageFile, USAGE_INSTRUCTION, recordUsageAttempt } from './usageCapture.mjs'
import { runStrategyTestCostCli, writeTextAtomic, writeJsonAtomic } from './costRecordingCli.mjs'
import { validateFindingPayload } from './findingSchema.mjs'
import { preexistingModifiedFiles, stageFile, stageDeletion } from './gitStaging.mjs'
import { planConsolidation } from './consolidator.mjs'
import { markPromoted } from './findingsSync.mjs'
import { backfillFindingIds } from './findingBackfill.mjs'

const SILENT = { write() {} }
const STAGE_SESSION = 'strategy-test session'
const INBOX_PATH_REL = 'skills/strategy-test/drafts/inbox.md'
const USAGE_INSTRUCTION_FILE = 'usage_instruction.txt'

const EXIT_FOR_CODE = {
  INVALID_RUN_ID: 1,
  INPUT_FILE_UNREADABLE: 1,
  MALFORMED_JSON: 1,
  MISSING_REQUIRED_FIELD: 1,
  INVALID_DESTINATION: 1,
  MISSING_USAGE_KEY: 1,
  INVALID_USAGE_KEY: 1,
  RUN_DIR_EXISTS: 2,
  LEFTOVER_INBOX: 2,
  RUN_NOT_ACTIVE: 2,
  RUN_ALREADY_FINALIZED: 2,
  RUN_FINALIZE_FAILED: 2,
  DOC_CONFLICT: 2,
  TOPIC_GROWTH_CONFLICT: 2,
  RUN_STATE_CORRUPT: 3,
  FINALIZE_INCOMPLETE: 3,
}

export function exitCodeFor(code) {
  if (!code) return 0
  return EXIT_FOR_CODE[code] ?? 1
}

function runnerError(code, message, extra = {}) {
  const err = new Error(message)
  err.code = code
  Object.assign(err, extra)
  return err
}

async function dirIsNonEmpty(path) {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return true
    const entries = await readdir(path)
    return entries.length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

async function inboxHasContent(repoRoot) {
  try {
    const raw = await readFile(join(repoRoot, INBOX_PATH_REL), 'utf8')
    return raw.trim().length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function beginRun({ runId, runsRoot, repoRoot, now = () => new Date().toISOString() }) {
  const validId = validateRunId(runId)
  if (await inboxHasContent(repoRoot)) {
    throw runnerError('LEFTOVER_INBOX', `${INBOX_PATH_REL} is not empty`)
  }
  const runDir = resolveRunDir({ runId: validId, runsRoot })
  if (await dirIsNonEmpty(runDir)) {
    throw runnerError('RUN_DIR_EXISTS', `${runDir} already exists and is not empty`)
  }

  let createdRunDir = false
  try {
    await mkdir(runDir, { recursive: true })
    createdRunDir = true
    await seedRunState(runDir, { runId: validId })
    await seedRunUsageFile(runDir)
    const initExit = await runStrategyTestCostCli(['init', runDir], { stdout: SILENT, stderr: SILENT })
    if (initExit !== 0) throw runnerError('COST_TRACKER_FAILED', 'cost tracker init failed')
    const startExit = await runStrategyTestCostCli(['start', runDir, STAGE_SESSION], { stdout: SILENT, stderr: SILENT, now })
    if (startExit !== 0) throw runnerError('COST_TRACKER_FAILED', 'cost tracker start failed')
    await writeTextAtomic(join(runDir, USAGE_INSTRUCTION_FILE), USAGE_INSTRUCTION)
    return {
      runId: validId,
      runDir,
      usageInstruction: USAGE_INSTRUCTION,
      usageInstructionPath: join(runDir, USAGE_INSTRUCTION_FILE),
      usageRequested: true,
    }
  } catch (error) {
    if (createdRunDir) {
      try { await rm(runDir, { recursive: true, force: true }) }
      catch { error.cleanup_failed = true }
    }
    throw error
  }
}

const FINDINGS_FILE = 'findings.jsonl'

// The two readRunState failures used to be reported as their own bare error code, which
// names the symptom and nothing else. RUN_NOT_ACTIVE in particular is the one a caller is
// least equipped to interpret: it reads as "the run ended" when it really means "there is
// no run here at all", and its repair depends on who is asking. A standalone strategy-test
// session opens its own run; a qa-browser-test unit never does — Stage 1 already did, so a
// RUN_NOT_ACTIVE there means the stored binding is stale and the repair is `rebind`.
// Naming both keeps the reader out of the source, which is where the fifth pass's probe
// had to go to work `begin` out.
function inactiveRunError(code, runDir) {
  if (code !== 'RUN_NOT_ACTIVE') {
    return runnerError(code, `cannot read run_state.json in ${runDir} (${code})`)
  }
  return runnerError(code, `no active strategy-test run at ${runDir} — it has no run_state.json.\n` +
    `  Open one with: strategy-test-run begin <run-id> --runs-root <root> --json\n` +
    `  Under qa-browser-test the run is opened by Stage 1, so this means the run's stored\n` +
    `  binding is stale: repair it with strategy-test-run rebind <qa-run-dir> --run-dir <path>.`)
}

async function requireActiveState(runDir, { allowFinalizeFailed = false } = {}) {
  const info = await readRunState(runDir)
  if (!info.ok) throw inactiveRunError(info.code, runDir)
  const status = info.state.status
  if (status === STATUSES.FINALIZED || status === STATUSES.FINALIZED_WITH_CONFLICTS) {
    throw runnerError('RUN_ALREADY_FINALIZED', `run is ${status}`)
  }
  if (status === STATUSES.FINALIZE_FAILED && !allowFinalizeFailed) {
    throw runnerError('RUN_FINALIZE_FAILED', 'run is finalize_failed')
  }
  return info.state
}

export async function captureFinding({ runDir, payload, now = () => new Date().toISOString() }) {
  await requireActiveState(runDir)
  const validated = validateFindingPayload(payload)
  const record = { ...validated, recorded_at: now() }
  await appendFile(join(runDir, FINDINGS_FILE), `${JSON.stringify(record)}\n`, 'utf8')
  return { ok: true, stored: true, stored_in: join(runDir, FINDINGS_FILE) }
}

const USAGE_KEY_MAX = 120

export function validateUsageKey(key) {
  if (typeof key !== 'string' || !key.trim()) {
    const err = new Error('usage_key is required')
    err.code = 'INVALID_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  const trimmed = key.trim()
  if (trimmed.length > USAGE_KEY_MAX || /[\x00-\x1F\x7F]/.test(trimmed)) {
    const err = new Error('invalid usage_key')
    err.code = 'INVALID_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  return trimmed
}

export async function recordUsage({ runDir, usageKey, rawText, now = () => new Date().toISOString() }) {
  if (!usageKey) {
    const err = new Error('usage_key is required')
    err.code = 'INVALID_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  const validKey = validateUsageKey(usageKey)
  await requireActiveState(runDir)
  return recordUsageAttempt({ runDir, usageKey: validKey, rawText, now })
}

function extractRejectionText(reason) {
  if (typeof reason === 'string') return reason
  if (reason instanceof Error) return reason.message ?? ''
  return null
}

export async function runChildTask({ runDir, prompt, usageKey, invoke, now = () => new Date().toISOString() }) {
  const augmented = `${prompt}\n\n${USAGE_INSTRUCTION}`
  try {
    const output = await invoke(augmented)
    const result = await recordUsage({ runDir, usageKey, rawText: output, now })
    return {
      output,
      usage_key: usageKey,
      captured: result.captured,
      ...(result.captured ? {} : { parse_status: result.parse_status }),
    }
  } catch (error) {
    const text = extractRejectionText(error)
    if (text !== null) {
      try { await recordUsage({ runDir, usageKey, rawText: text, now }) }
      catch { /* suppress secondary failure */ }
    }
    throw error
  }
}

const STAGE_CONSOLIDATE = 'consolidate findings'
const STAGE_AGGREGATE = 'aggregate cost report'
const CONSOLIDATION_REPORT = 'consolidation_report.json'

async function endStage(runDir, stage, now) {
  await runStrategyTestCostCli(['end', runDir, stage], { stdout: SILENT, stderr: SILENT, now })
}
async function startStage(runDir, stage, now) {
  await runStrategyTestCostCli(['start', runDir, stage], { stdout: SILENT, stderr: SILENT, now })
}

async function ensureDirFor(absPath) {
  await mkdir(dirname(absPath), { recursive: true })
}

async function applyWritesAndStage({ plan, repoRoot, runDir, state }) {
  let current = state
  const alreadyApplied = new Set(current.finalize_checkpoint.applied_doc_files)
  const plannedHashes = current.finalize_checkpoint.planned_doc_file_hashes

  for (const write of plan.writes) {
    const absPath = join(repoRoot, write.path)

    if (alreadyApplied.has(write.path)) {
      // Already applied in a prior attempt — just ensure it's staged
      if (!current.finalize_checkpoint.staged_doc_files.includes(write.path)) {
        await stageFile({ cwd: repoRoot, path: write.path })
        current = updateCheckpoint(current, {
          staged_doc_files: [...current.finalize_checkpoint.staged_doc_files, write.path],
        })
        await writeRunState(runDir, current)
      }
      continue
    }

    const currentHash = await hashFile(absPath)
    if (plannedHashes[write.path] && currentHash === plannedHashes[write.path]) {
      // Runner-owned partial write; mark applied + re-stage
      await stageFile({ cwd: repoRoot, path: write.path })
      const promotedEntry = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
        ?? { destination: write.path, action: write.action }
      current = updateCheckpoint(current, {
        applied_doc_files: [...current.finalize_checkpoint.applied_doc_files, write.path],
        staged_doc_files: [...new Set([...current.finalize_checkpoint.staged_doc_files, write.path])],
        already_promoted: current.finalize_checkpoint.already_promoted.some((p) => p.destination === promotedEntry.destination)
          ? current.finalize_checkpoint.already_promoted
          : [...current.finalize_checkpoint.already_promoted, promotedEntry],
      })
      await writeRunState(runDir, current)
      continue
    }

    await ensureDirFor(absPath)
    await writeTextAtomic(absPath, write.content)
    await stageFile({ cwd: repoRoot, path: write.path })
    const promotedEntry = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
      ?? { destination: write.path, action: write.action }
    current = updateCheckpoint(current, {
      applied_doc_files: [...current.finalize_checkpoint.applied_doc_files, write.path],
      staged_doc_files: [...new Set([...current.finalize_checkpoint.staged_doc_files, write.path])],
      already_promoted: current.finalize_checkpoint.already_promoted.some((p) => p.destination === promotedEntry.destination)
        ? current.finalize_checkpoint.already_promoted
        : [...current.finalize_checkpoint.already_promoted, promotedEntry],
    })
    await writeRunState(runDir, current)
  }

  // Deletions: run if not already staged
  for (const del of plan.deletions) {
    if (current.finalize_checkpoint.staged_doc_files.includes(del)) continue
    try {
      await stageDeletion({ cwd: repoRoot, path: del })
    } catch (error) {
      if (!error.stderr?.includes('did not match')) throw error
    }
    current = updateCheckpoint(current, {
      staged_doc_files: [...current.finalize_checkpoint.staged_doc_files, del],
    })
    await writeRunState(runDir, current)
  }
  return current
}

async function computePrewriteHashes(plan, repoRoot) {
  const prewrite = {}
  const planned = {}
  for (const w of plan.writes) {
    prewrite[w.path] = await hashFile(join(repoRoot, w.path))
    planned[w.path] = hashString(w.content)
  }
  return { prewrite, planned }
}

function detectConflicts({ plan, state }) {
  const applied = new Set(state.finalize_checkpoint.applied_doc_files)
  const preexisting = new Set(state.finalize_checkpoint.preexisting_modified_files ?? [])
  const docConflicts = []

  for (const write of plan.writes) {
    if (applied.has(write.path)) continue
    if (preexisting.has(write.path)) docConflicts.push(write.path)
  }
  for (const del of plan.deletions) {
    if (preexisting.has(del)) docConflicts.push(del)
  }

  if (docConflicts.length > 0) {
    return { conflictType: 'DOC_CONFLICT', blockedFiles: [...new Set(docConflicts)].sort() }
  }
  return { conflictType: 'none', blockedFiles: [] }
}

function markConflictSkips(plan, blockedFiles) {
  const blockedSet = new Set(blockedFiles)
  const extraSkipped = []
  for (const write of plan.writes) {
    if (!blockedSet.has(write.path)) continue
    const fromPromoted = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
    if (fromPromoted) {
      extraSkipped.push({ destination: write.path, reason: 'blocked_by_conflict' })
    }
  }
  return {
    ...plan.consolidationReport,
    promoted: plan.consolidationReport.promoted.filter((p) => !blockedSet.has(p.destination)),
    skipped: [...plan.consolidationReport.skipped, ...extraSkipped],
    blocked_files: blockedFiles,
  }
}

// Reads findings, stamps finding_id on any record lacking one, and atomically
// persists the file only if something changed (mirrors findingsSync.ensureBackfilledFindingIds).
async function ensureBackfilledFindingIdsInRun(runDir, runId) {
  let raw
  try { raw = await readFile(join(runDir, FINDINGS_FILE), 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  const records = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { records.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  const backfilled = backfillFindingIds(records, { runId })
  const changed = backfilled.some((r, i) => r.finding_id !== records[i]?.finding_id)
  if (!changed) return
  const lines = backfilled.map((f) => JSON.stringify(f)).join('\n') + '\n'
  await writeTextAtomic(join(runDir, FINDINGS_FILE), lines)
}

async function closeStageIfNeeded(runDir, state, stage, now) {
  if (state.finalize_checkpoint.closed_stages.includes(stage)) return state
  await endStage(runDir, stage, now)
  const next = appendClosedStage(state, stage)
  await writeRunState(runDir, next)
  return next
}

async function openStageIfNeeded(runDir, state, stage, now) {
  if (state.finalize_checkpoint.closed_stages.includes(stage)) return
  await startStage(runDir, stage, now)
}

export async function finalizeRun({ runDir, repoRoot, now = () => new Date().toISOString() }) {
  const state0 = await requireActiveState(runDir, { allowFinalizeFailed: true })
  let state = state0

  await endStage(runDir, STAGE_SESSION, now)
  if (state.finalize_checkpoint.preexisting_modified_files === null) {
    const modified = await preexistingModifiedFiles({ cwd: repoRoot })
    state = updateCheckpoint(state, { preexisting_modified_files: modified })
    await writeRunState(runDir, state)
  }
  state = appendClosedStage(state, STAGE_SESSION)
  await writeRunState(runDir, state)

  await openStageIfNeeded(runDir, state, STAGE_CONSOLIDATE, now)
  // Back-fill finding_id on any pre-existing records that lack one before any
  // identity-keyed operation (spec §C2). planConsolidation re-reads the file
  // so promotedFindings will carry real ids after this point.
  await ensureBackfilledFindingIdsInRun(runDir, state.run_id)
  const plan = await planConsolidation({ runDir, repoRoot, runId: state.run_id })

  if (Object.keys(state.finalize_checkpoint.prewrite_doc_file_hashes).length === 0
      && Object.keys(state.finalize_checkpoint.planned_doc_file_hashes).length === 0
      && (plan.writes.length > 0 || plan.deletions.length > 0)) {
    const { prewrite, planned } = await computePrewriteHashes(plan, repoRoot)
    state = updateCheckpoint(state, {
      prewrite_doc_file_hashes: prewrite,
      planned_doc_file_hashes: planned,
    })
    await writeRunState(runDir, state)
  }

  const { conflictType, blockedFiles } = detectConflicts({ plan, state })
  if (conflictType !== 'none') {
    const report = {
      ...markConflictSkips(plan, blockedFiles),
      conflict_type: conflictType,
    }
    await writeJsonAtomic(join(runDir, CONSOLIDATION_REPORT), report)
    state = await closeStageIfNeeded(runDir, state, STAGE_CONSOLIDATE, now)
    await openStageIfNeeded(runDir, state, STAGE_AGGREGATE, now)
    const exit = await runStrategyTestCostCli(
      ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
      { stdout: SILENT, stderr: SILENT, now },
    )
    state = await closeStageIfNeeded(runDir, state, STAGE_AGGREGATE, now)
    state = { ...state, status: STATUSES.FINALIZED_WITH_CONFLICTS }
    await writeRunState(runDir, state)

    const err = runnerError(conflictType, `${conflictType} blocked ${blockedFiles.length} files`)
    err.blocked_files = blockedFiles
    err.promoted_findings = report.promoted.length
    err.staged_files = state.finalize_checkpoint.staged_doc_files
    if (exit === 0) {
      err.cost_report_json = join(runDir, 'cost_report.json')
      err.cost_report_md = join(runDir, 'cost_report.md')
    }
    throw err
  }

  let appliedState
  try {
    appliedState = await applyWritesAndStage({ plan, repoRoot, runDir, state })
  } catch (error) {
    state = { ...state, status: STATUSES.FINALIZE_FAILED }
    try { await writeRunState(runDir, state) } catch { /* best effort */ }
    const err = runnerError('FINALIZE_INCOMPLETE', error.message ?? 'finalize failed')
    err.staged_files = state.finalize_checkpoint.staged_doc_files
    err.promoted_findings = state.finalize_checkpoint.already_promoted.length
    throw err
  }
  state = appliedState
  // Stamp promoted_at on findings actually promoted (best-effort; does not affect finalize state machine)
  try { await markPromoted(runDir, plan.promotedFindings ?? [], now) } catch { /* best effort */ }
  await writeJsonAtomic(join(runDir, CONSOLIDATION_REPORT), plan.consolidationReport)
  state = await closeStageIfNeeded(runDir, state, STAGE_CONSOLIDATE, now)

  await openStageIfNeeded(runDir, state, STAGE_AGGREGATE, now)
  const aggExit = await runStrategyTestCostCli(
    ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
    { stdout: SILENT, stderr: SILENT, now },
  )
  if (aggExit !== 0) {
    state = { ...state, status: STATUSES.FINALIZE_FAILED }
    try { await writeRunState(runDir, state) } catch { /* best effort */ }
    const err = runnerError('FINALIZE_INCOMPLETE', 'cost aggregate failed')
    err.staged_files = state.finalize_checkpoint.staged_doc_files
    err.promoted_findings = state.finalize_checkpoint.already_promoted.length
    throw err
  }
  state = await closeStageIfNeeded(runDir, state, STAGE_AGGREGATE, now)
  state = { ...state, status: STATUSES.FINALIZED }
  await writeRunState(runDir, state)

  return {
    ok: true,
    runId: state.run_id,
    runDir,
    cost_report_json: join(runDir, 'cost_report.json'),
    cost_report_md: join(runDir, 'cost_report.md'),
    promoted_findings: plan.consolidationReport.promoted.length,
    staged_files: state.finalize_checkpoint.staged_doc_files,
  }
}
