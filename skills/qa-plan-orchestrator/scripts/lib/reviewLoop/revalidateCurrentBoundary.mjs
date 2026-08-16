import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadState } from '../workflowState/runStateIO.mjs'
import { hasPendingRefactorRepair } from './refactorRepairPaths.mjs'

export class LegacyReviewRevalidationError extends Error {
  constructor(cause) {
    super(`HALT_LEGACY_REVIEW_REVALIDATION: ${cause.message}`)
    this.name = 'LegacyReviewRevalidationError'
  }
}

async function readMigrationReceipt(runDir, task) {
  const relativePath = String(task?.legacy_review_backedge_migration?.receipt_path || '')
  if (!relativePath) throw new LegacyReviewRevalidationError(new Error('migration receipt path missing'))
  return JSON.parse(await readFile(join(runDir, relativePath), 'utf8'))
}

export async function assertReplayDraftDigest(runDir, task) {
  const receipt = await readMigrationReceipt(runDir, task)
  const source = receipt.sources.find((row) => row.role === 'phase5a_draft')
  const content = source ? await readFile(join(runDir, source.relative_path), 'utf8').catch(() => '') : ''
  const digest = createHash('sha256').update(content).digest('hex')
  if (!source || source.sha256 !== digest) {
    throw new LegacyReviewRevalidationError(new Error('receipt-pinned Phase5a draft drift'))
  }
}

export async function resolveReplayProtectedDraftPath(runDir, task, fallbackPath) {
  const receipt = await readMigrationReceipt(runDir, task)
  const relativePath = receipt.sources.find((source) => source.role === 'phase5a_draft')?.relative_path
  return relativePath ? join(runDir, relativePath) : fallbackPath
}

export async function runRevalidateCurrentBoundary({ featureId, runDir, phaseId, postValidate }) {
  if (phaseId !== 'phase5a') return false
  const state = await loadState(featureId, runDir)
  if (state.task.review_transition?.action !== 'revalidate_current') return false
  if (await hasPendingRefactorRepair({
    phaseId,
    runDir,
    round: Number(state.task.phase5a_round || 1),
  })) return false
  await postValidate(featureId, runDir, phaseId, 0)
  return true
}
