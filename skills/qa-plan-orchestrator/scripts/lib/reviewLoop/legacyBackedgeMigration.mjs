import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { nowIso, readJson, writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { reviewRoundPaths } from './reviewRoundPaths.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'

const LEGACY_MIGRATION_VERSION = 1
const RECEIPT_NAME = 'legacy_review_backedge_migration_v1.json'

export class LegacyBackedgeMigrationError extends Error {
  constructor(reasonCode) {
    super(`HALT_LEGACY_REVIEW_MIGRATION: ${reasonCode}`)
    this.name = 'LegacyBackedgeMigrationError'
    this.reasonCode = reasonCode
  }
}

function hasExactLegacyShape(task, evidence) {
  return task?.current_phase === 'phase_5b_checkpoint_refactor' &&
    task?.return_to_phase === 'phase5a' &&
    Number(task?.phase5a_round) === 5 &&
    Number(task?.phase5b_round) >= 1 &&
    evidence?.phase5aAccepted === true &&
    evidence?.phase5bCheckpoint === true &&
    evidence?.lineageValid === true
}

export function migrateLegacyReviewBackedge({ task, evidence }) {
  if (!hasExactLegacyShape(task, evidence)) {
    return { applied: false, reasonCode: 'legacy_shape_not_recognized' }
  }
  if (task?.legacy_review_backedge_migration?.schema_version === LEGACY_MIGRATION_VERSION) {
    return { applied: false, reasonCode: 'legacy_migration_already_applied' }
  }
  const transition = {
    action: 'revalidate_current',
    currentPhase: 'phase5a',
    nextPhase: 'phase5a',
    reasonCode: 'legacy_review_backedge_migrated',
  }
  return {
    applied: true,
    task: {
      ...task,
      review_transition: transition,
      return_to_phase: 'phase5a',
      latest_draft_phase: 'phase5a',
    },
    traceEvent: { event: 'legacy_review_backedge_migrated', transition },
  }
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

async function readLegacyArtifact(path) {
  const content = await readFile(path, 'utf8')
  return { path, content, sha256: sha256(content) }
}

function source(role, artifact, runDir, round) {
  return { role, relative_path: relative(runDir, artifact.path), round, sha256: artifact.sha256 }
}

function receiptFor({ featureId, runKey, task, phase5bRound, sources }) {
  return {
    schema_version: 1, migration_id: 'legacy-phase5b-backedge-v1', feature_id: featureId,
    run_key: runKey, phase5a_round: 5, phase5b_round: phase5bRound,
    preserved_counters: { phase5a_round: Number(task.phase5a_round), phase5a_attempts: Number(task.phase5a_attempts || 0), phase5b_round: Number(task.phase5b_round), phase5b_attempts: Number(task.phase5b_attempts || 0) }, sources,
    target_transition: { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'legacy_review_backedge_migrated' },
  }
}

function hasPassingValidation(run, phase, attempt) {
  return Array.isArray(run?.validation_history) && run.validation_history.some((row) =>
    row?.phase === phase && Number(row?.attempt) === attempt && row?.verdict === 'pass' &&
    Array.isArray(row?.validators) && row.validators.length > 0 &&
    row.validators.every((validator) => validator?.ok === true))
}

function receiptSha256(receipt) {
  return sha256(`${JSON.stringify(receipt, null, 2)}\n`)
}

async function publishReceipt(path, receipt) {
  const bytes = `${JSON.stringify(receipt, null, 2)}\n`
  const existing = await readJson(path, null)
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(receipt)) throw new LegacyBackedgeMigrationError('receipt_digest_mismatch')
    return sha256(await readFile(path, 'utf8'))
  }
  try { await writeFileAtomicExclusive(path, bytes) } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const raced = await readJson(path, null)
    if (JSON.stringify(raced) !== JSON.stringify(receipt)) throw new LegacyBackedgeMigrationError('receipt_digest_mismatch')
  }
  return sha256(await readFile(path, 'utf8'))
}

async function hasMigrationTrace(runDir) {
  const trace = await readFile(join(runDir, 'trace.jsonl'), 'utf8').catch(() => '')
  return trace.split('\n').filter(Boolean).some((line) => {
    try { return JSON.parse(line).name === 'legacy_review_backedge_migrated' } catch { return false }
  })
}

function legacyEvidence({ phase5aDraft, phase5aDelta, phase5bAudit, phase5bDelta }) {
  return {
    phase5aAccepted: /^\s*-\s*accept\s*$/mi.test(phase5aDelta.content),
    phase5bCheckpoint: phase5bAudit.content.trim().length > 0 && /^\s*-\s*return phase5a\s*$/mi.test(phase5bDelta.content),
    lineageValid: phase5aDraft.content.trim().length > 0,
  }
}

async function loadMigrationArtifacts({ featureId, runDir, state }) {
  const phase5bRound = Number(state.task.phase5b_round)
  const phase5a = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 5 })
  const phase5b = reviewRoundPaths({ phaseId: 'phase5b', featureId, runDir, round: phase5bRound })
  const artifacts = await Promise.all([
    readLegacyArtifact(phase5a.draft), readLegacyArtifact(phase5a.reviewDelta),
    readLegacyArtifact(phase5b.draft), readLegacyArtifact(phase5b.reviewNotes), readLegacyArtifact(phase5b.reviewDelta),
  ])
  return { artifacts, phase5bRound }
}

function buildNormalizedState({ state, migration, recovered, phase5aDraft, receiptDigest }) {
  const transition = { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'legacy_review_backedge_migrated' }
  return {
    ...state,
    task: { ...(recovered ? state.task : migration.task), latest_draft_path: phase5aDraft.path, rerun_active_for_phase: 'phase5a', review_transition: transition, legacy_review_backedge_migration: { schema_version: 1, receipt_path: `context/${RECEIPT_NAME}`, receipt_sha256: receiptDigest, status: 'normalized' } },
    run: { ...state.run },
  }
}

async function appendMigrationTraceOnce(runDir, task, artifacts) {
  if (await hasMigrationTrace(runDir)) return
  await appendTrace(runDir, buildStepRecord({
    stage: 'phase5a', attempt: Number(task.phase5a_round), timestamp: nowIso(),
    name: 'legacy_review_backedge_migrated', status: 'ok',
    reason: `legacy_review_backedge_migrated: ${JSON.stringify(Object.fromEntries(artifacts.map(({ path, sha256: digest }) => [path, digest])))}`,
  }))
}

export async function migrateLegacyReviewBackedgeFromRunDir({ featureId, runDir, state, hooks = {} }) {
  if (state.task?.legacy_review_backedge_migration?.status === 'boundary_revalidated') {
    return { applied: false, reasonCode: 'legacy_migration_complete' }
  }
  const exactRequested = state.task?.current_phase === 'phase_5b_checkpoint_refactor' &&
    state.task?.return_to_phase === 'phase5a' && Number(state.task?.phase5a_round) === 5
  try {
    const { artifacts, phase5bRound } = await loadMigrationArtifacts({ featureId, runDir, state })
    const [phase5aDraft, phase5aDelta, phase5bDraft, phase5bAudit, phase5bDelta] = artifacts
    if (!hasPassingValidation(state.run, 'phase5a', 5) || !hasPassingValidation(state.run, 'phase5b', phase5bRound)) {
      throw new LegacyBackedgeMigrationError('validation_lineage_missing')
    }
    const migration = migrateLegacyReviewBackedge({
      task: state.task,
      evidence: legacyEvidence({ phase5aDraft, phase5aDelta, phase5bAudit, phase5bDelta }),
    })
    const recovered = state.task?.legacy_review_backedge_migration?.schema_version === 1
    if (!migration.applied && !recovered) {
      if (exactRequested) throw new LegacyBackedgeMigrationError('round_lineage_invalid')
      return migration
    }
    const sources = [source('phase5a_draft', phase5aDraft, runDir, 5), source('phase5a_delta', phase5aDelta, runDir, 5), source('phase5b_draft', phase5bDraft, runDir, phase5bRound), source('phase5b_audit', phase5bAudit, runDir, phase5bRound), source('phase5b_delta', phase5bDelta, runDir, phase5bRound)]
    const receiptPath = join(runDir, 'context', RECEIPT_NAME)
    const receipt = receiptFor({ featureId, runKey: state.task.run_key || state.run.run_key, task: state.task, phase5bRound, sources })
    const receiptDigest = await publishReceipt(receiptPath, receipt)
    await hooks.afterReceipt?.()
    const normalizedState = buildNormalizedState({ state, migration, recovered, phase5aDraft, receiptDigest })
    await saveState(normalizedState)
    await hooks.afterTaskSave?.()
    await appendMigrationTraceOnce(runDir, normalizedState.task, artifacts)
    await hooks.afterTrace?.()
    return { ...migration, applied: true, state: normalizedState }
  } catch (error) {
    if (error?.message === 'crash') throw error
    if (error instanceof LegacyBackedgeMigrationError) throw error
    if (exactRequested) throw new LegacyBackedgeMigrationError('artifact_integrity_unreadable')
    return { applied: false, reasonCode: 'legacy_shape_not_recognized' }
  }
}
