import { createHash } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { archiveFailedRoundOutputs } from '../postValidate/roundArchival.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'

export const MAX_REFACTOR_REPAIRS = 2

const sha256 = (content) => createHash('sha256').update(content).digest('hex')

function roundFromPaths(paths) {
  for (const path of paths) {
    const match = String(path || '').match(/_r(\d+)(?:\.|_)/)
    if (match) return Number(match[1])
  }
  return 1
}

function isReviewerArtifact(path) {
  const name = basename(path)
  return String(path).includes('/seeds/') ||
    /_review_output_r\d+\.md$/.test(name) ||
    /^(review_notes|review_delta|checkpoint_audit|checkpoint_delta)_/.test(name)
}

export function partitionReviewRoundOutputs(outputFiles = []) {
  return {
    reviewer: outputFiles.filter(isReviewerArtifact),
    refactor: outputFiles.filter((path) => !isReviewerArtifact(path)),
  }
}

export function refactorRepairStatePath(runDir, phaseId, round) {
  return join(runDir, 'eval', `${phaseId}_refactor_repairs_r${round}.json`)
}

export function refactorRepairFeedbackPath(runDir, phaseId, round, attempt) {
  return join(runDir, 'context', `${phaseId}_refactor_repair_feedback_r${round}_a${attempt}.md`)
}

function withRepairAttempt(path, attempt) {
  if (!path) return ''
  const extensionAt = String(path).lastIndexOf('.')
  if (extensionAt < 0) return `${path}_repair_a${attempt}`
  return `${path.slice(0, extensionAt)}_repair_a${attempt}${path.slice(extensionAt)}`
}

function repairArtifactPaths(paths, attempt) {
  const refactorOutput = paths.refactor.find((path) => basename(path).includes('_refactor_output_'))
  const preservationAudit = paths.refactor.find((path) => basename(path).startsWith('coverage_preservation_audit_'))
  return {
    refactorOutputPath: withRepairAttempt(refactorOutput, attempt),
    preservationAuditPath: withRepairAttempt(preservationAudit, attempt),
  }
}

async function digestArtifacts(paths) {
  return Promise.all(paths.map(async (path) => ({ path, sha256: sha256(await readFile(path, 'utf8')) })))
}

async function assertReviewerDigests(expected) {
  const current = await digestArtifacts(expected.map((row) => row.path))
  const drift = expected.filter((row, index) => row.path !== current[index].path || row.sha256 !== current[index].sha256)
  if (drift.length > 0) {
    throw new Error(`REVIEWER_ANALYSIS_DRIFT: ${drift.map((row) => row.path).join(', ')}`)
  }
}

function closePendingAttempt(attempts, failures) {
  if (attempts.length === 0) return []
  return attempts.map((attempt, index) => index === attempts.length - 1 && attempt.status === 'pending'
    ? { ...attempt, status: 'failed', failures: [...failures] }
    : attempt)
}

async function writeRepairFeedback(path, phaseId, round, attempt, findings) {
  await mkdir(dirname(path), { recursive: true })
  const body = [
    `# Refactor-only repair — ${phaseId} r${round} attempt ${attempt}`,
    '',
    'Reviewer analysis is digest-pinned and remains authoritative. Apply every exact failure below without re-running or re-judging the review.',
    '',
    ...findings.map((finding) => `- ${finding.id} | owner=${finding.owner} | ${finding.label}: ${finding.failure}`),
    '',
  ].join('\n')
  await writeFile(path, body, 'utf8')
}

export async function prepareRefactorOnlyRepair({
  phaseId, runDir, outputFiles, findings, protectedOutputFiles = [], archiveOutputs = archiveFailedRoundOutputs,
}) {
  const protectedPaths = new Set(protectedOutputFiles)
  const round = roundFromPaths(outputFiles)
  const paths = partitionReviewRoundOutputs(outputFiles)
  const statePath = refactorRepairStatePath(runDir, phaseId, round)
  const prior = await readJson(statePath, null)
  const reviewerArtifacts = prior?.reviewer_artifacts || await digestArtifacts(paths.reviewer)
  if (prior) await assertReviewerDigests(reviewerArtifacts)
  const failures = findings.map((finding) => `${finding.label}: ${finding.failure}`)
  const closedAttempts = closePendingAttempt(prior?.attempts || [], failures)
  const failureHistory = [...(prior?.failure_history || []), { failures, finding_ids: findings.map((row) => row.id) }]
  if (closedAttempts.length >= MAX_REFACTOR_REPAIRS) {
    const exhausted = {
      schema_version: 1, phase_id: phaseId, round, status: 'exhausted',
      reviewer_artifacts: reviewerArtifacts, attempts: closedAttempts, failure_history: failureHistory,
    }
    await writeJsonAtomic(statePath, exhausted)
    const archived = await archiveOutputs(
      paths.refactor.filter((path) => !protectedPaths.has(path)), nowCompactTimestamp(), { runDir, phaseId },
    )
    return { exhausted: true, state: exhausted, statePath, archived }
  }

  const attempt = closedAttempts.length + 1
  const repairArtifacts = repairArtifactPaths(paths, attempt)
  const feedbackPath = refactorRepairFeedbackPath(runDir, phaseId, round, attempt)
  await writeRepairFeedback(feedbackPath, phaseId, round, attempt, findings)
  const outputDraftPath = join(runDir, 'drafts', `qa_plan_${phaseId}_r${round}_repair_a${attempt}.md`)
  const pending = {
    schema_version: 1, phase_id: phaseId, round, status: 'pending',
    reviewer_artifacts: reviewerArtifacts,
    protected_output_files: [...protectedPaths],
    output_draft_path: outputDraftPath,
    attempts: [...closedAttempts, {
      attempt, status: 'pending', feedback_path: feedbackPath, output_draft_path: outputDraftPath,
      refactor_output_path: repairArtifacts.refactorOutputPath,
      preservation_audit_path: repairArtifacts.preservationAuditPath,
      finding_ids: findings.map((row) => row.id),
    }],
    failure_history: failureHistory,
  }
  await writeJsonAtomic(statePath, pending)
  const archived = await archiveOutputs(
    paths.refactor.filter((path) => !protectedPaths.has(path)), nowCompactTimestamp(), { runDir, phaseId },
  )
  return { exhausted: false, state: pending, statePath, feedbackPath, outputDraftPath, attempt, archived }
}

export async function completeRefactorRepair({ phaseId, runDir, outputFiles = [] }) {
  const statePath = refactorRepairStatePath(runDir, phaseId, roundFromPaths(outputFiles))
  const prior = await readJson(statePath, null)
  if (!prior || prior.status !== 'pending') return null
  await assertReviewerDigests(prior.reviewer_artifacts || [])
  const attempts = (prior.attempts || []).map((attempt, index, all) =>
    index === all.length - 1 && attempt.status === 'pending' ? { ...attempt, status: 'passed' } : attempt)
  const completed = { ...prior, status: 'completed', attempts }
  await writeJsonAtomic(statePath, completed)
  return completed
}

export async function loadPendingRefactorRepair({ phaseId, runDir, round }) {
  const state = await readJson(refactorRepairStatePath(runDir, phaseId, round), null)
  if (state?.status === 'exhausted' && state.round >= 5) {
    throw new Error(`HALT_REASON: review-round-exhausted\nPHASE: ${phaseId}\nReviewer round ${state.round} exhausted both refactor-only repairs; another dispatch is forbidden.`)
  }
  if (!state || state.status !== 'pending') return null
  await assertReviewerDigests(state.reviewer_artifacts || [])
  return state
}

export async function hasPendingRefactorRepair({ phaseId, runDir, round }) {
  const state = await readJson(refactorRepairStatePath(runDir, phaseId, round), null)
  return state?.status === 'pending'
}

export async function pendingRefactorRepairOutputFiles({ phaseId, runDir, round }) {
  const state = await loadPendingRefactorRepair({ phaseId, runDir, round })
  if (!state) return []
  const pending = state.attempts.find((attempt) => attempt.status === 'pending')
  return [pending?.refactor_output_path, pending?.preservation_audit_path, pending?.output_draft_path].filter(Boolean)
}
