import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { validateSpineObligations } from './validateSpineObligations.mjs'
import { buildSpineCoverageReceipt, sha256, verifySpineCoverageReceipt } from './spineCoverageReceipt.mjs'
import { ensureSourceObligationReview } from './sourceReviewIo.mjs'
import { confinedSourcePath } from './sourcePathPolicy.mjs'
import { clearStall, recordFailedAttempt } from '../stall/stallRule.mjs'
import { stallQuestion } from '../stall/stallQuestions.mjs'
import { resolvedSpineClarificationObligations } from './spineClarificationCoverage.mjs'

const artifact = async (path, bytes) => ({ path, bytes: bytes ?? await readFile(path, 'utf8') })
const relativeArtifact = (runDir, path, bytes, receiptPath = path) => artifact(path, bytes)
  .then((row) => ({ ...row, path: receiptPath.slice(runDir.length + 1) }))

async function decisionSnapshot(runDir) {
  const rawPath = join(runDir, 'clarification', 'decisions.json')
  let present = true
  let decisions
  try {
    decisions = JSON.parse(await readFile(rawPath, 'utf8'))
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    present = false
    decisions = {}
  }
  const value = { presence: present ? 'present' : 'absent', decisions }
  const path = join(runDir, 'context', 'spine_decision_snapshot.json')
  await writeJsonAtomic(path, value)
  return { path, rawPath: present ? rawPath : null }
}

function reviewPrompt({ featureId, paths, digests, expectedReviewStatus }) {
  const clarification = paths.clarification_coverage ? `, clarification coverage ${paths.clarification_coverage}` : ''
  return [
    `Independently review the source-to-spine bindings for ${featureId}.`,
    `Read obligations ${paths.obligations}, bindings ${paths.bindings}, candidate spine ${paths.spine}, decisions ${paths.decision_snapshot}${clarification}, and source review ${paths.source_review}.`,
    'Check each represented target preserves the source obligation meaning. Equivalence needs current shared-path/common-oracle evidence; exclusion needs current decision authority. Unknown or required client metadata must not be weakened.',
    `Set feature_id to ${featureId}.`,
    `Bind these exact digests in the output: ${JSON.stringify(digests)}.`,
    `The deterministic gate expects status ${expectedReviewStatus}; use changes_required instead if any other defect exists. Write per-obligation findings to ${paths.spine_review}.`,
  ].join('\n')
}

function reviewFailures(review, digests, expectedStatus) {
  const failures = review?.status === expectedStatus ? [] : [`spine review is ${review?.status ?? 'missing'}; expected ${expectedStatus}`]
  for (const [field, digest] of Object.entries(digests)) {
    if (review?.[field] !== digest) failures.push(`spine review hash mismatch: ${field}`)
  }
  return failures
}

function bindingFailures(review, digests) {
  return Object.entries(digests).flatMap(([field, digest]) => review?.[field] === digest ? [] : [`spine review hash mismatch: ${field}`])
}

function manifestSourcePaths(runDir, manifest) {
  return Object.fromEntries((manifest.sources ?? []).map((source) => [
    source.source_id, confinedSourcePath(runDir, source.path).absolutePath,
  ]))
}

export const SPINE_REVIEW_STALL_PHASE = 'phase2_5_spine_review'

// Stall rule (#958): a changes_required review whose non-preserved obligation
// set equals the previous review's halts instead of redispatching again.
const unresolvedFindingIds = (review) => (review.findings ?? [])
  .filter((finding) => finding?.verdict !== 'preserved')
  .map((finding) => finding.obligation_id ?? finding.id)
  .filter(Boolean)

async function requestResolverRepair(redispatchResolver, payload, { runDir } = {}) {
  if (runDir) {
    const reasonCode = 'SPINE_REVIEW_CHANGES_REQUIRED'
    const stall = await recordFailedAttempt({
      runDir, phaseId: SPINE_REVIEW_STALL_PHASE, reasonCode, ids: unresolvedFindingIds(payload.review),
      question: stallQuestion({ phaseId: SPINE_REVIEW_STALL_PHASE, reasonCode }),
    })
    if (stall) throw stall
  }
  await redispatchResolver(payload)
  throw new Error('SPINE_REVIEW_REDISPATCHED: resume after the repaired attempt is ready')
}

async function loadArtifacts({ runDir, spinePath, bindingsPath }) {
  const context = join(runDir, 'context')
  const paths = {
    source_manifest: join(context, 'spine_source_manifest.json'), obligations: join(context, 'spine_source_obligations.json'),
    bindings: bindingsPath, spine: spinePath, source_review: join(context, 'spine_source_review.json'),
    spine_review: join(context, 'spine_obligation_review.json'),
    clarification_coverage: join(context, 'spine_clarification_coverage.json'),
  }
  const snapshot = await decisionSnapshot(runDir)
  paths.decision_snapshot = snapshot.path
  const loaded = await Promise.all(Object.entries(paths).map(async ([role, path]) => {
    if (role === 'spine_review') return null
    if (role === 'clarification_coverage' && !(await fileExists(path))) return null
    return [role, await relativeArtifact(runDir, path)]
  }))
  const artifacts = Object.fromEntries(loaded.filter(Boolean))
  if (!artifacts.clarification_coverage) delete paths.clarification_coverage
  if (snapshot.rawPath) artifacts.raw_decisions = await relativeArtifact(runDir, snapshot.rawPath)
  const manifest = JSON.parse(artifacts.source_manifest.bytes)
  const sourcePacket = await ensureSourceObligationReview({
    manifestPath: paths.source_manifest, ledgerPath: paths.obligations,
    reviewPath: paths.source_review, sourcePathsById: manifestSourcePaths(runDir, manifest),
  })
  return { paths, snapshot, artifacts, sourcePacket }
}

function sourcePendingObligations(ledger) {
  return (ledger.obligations ?? []).filter((row) => row.required_client_journey?.status === 'unresolved')
}

async function resolvedSourcePending({ runDir, artifacts, paths, ledger }) {
  const pending = sourcePendingObligations(ledger)
  if (pending.length === 0 || !artifacts.clarification_coverage) return []
  const reviewBytes = await readFile(paths.spine_review).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
  const coverage = JSON.parse(artifacts.clarification_coverage.bytes)
  const decisions = artifacts.raw_decisions ? JSON.parse(artifacts.raw_decisions.bytes) : {}
  const spineReview = reviewBytes ? JSON.parse(reviewBytes) : null
  const resolved = resolvedSpineClarificationObligations({
    coverage, pending, decisions, spineReview,
    spineReviewSha256: reviewBytes ? sha256(reviewBytes) : null,
    allowPendingSourceResolution: true,
  })
  const sourceResolutionIds = new Set((coverage.mappings ?? [])
    .filter((row) => row.disposition === 'source_resolution')
    .map((row) => row.obligation_id))
  const capturesPendingReview = spineReview?.status === 'needs_clarification'
    && resolved.resolvedIds.some((id) => sourceResolutionIds.has(id))
  if (capturesPendingReview) {
    const path = join(runDir, 'context', `spine_source_resolution_review.${sha256(reviewBytes).slice(0, 12)}.json`)
    if (!(await fileExists(path))) await writeFile(path, reviewBytes)
    paths.source_resolution_review = path
    artifacts.source_resolution_review = await relativeArtifact(runDir, path)
  }
  return resolved.resolvedIds
}

async function ensureSpineReview({ featureId, runDir, paths, digests, expectedReviewStatus, redispatchResolver, beforeReview }) {
  if (beforeReview) await beforeReview({ featureId, paths, digests, expectedReviewStatus })
  if (await fileExists(paths.spine_review)) {
    const existingBytes = await readFile(paths.spine_review, 'utf8')
    const existing = JSON.parse(existingBytes)
    const stale = bindingFailures(existing, digests)
    if (stale.length) await rename(paths.spine_review, `${paths.spine_review}.stale-${sha256(existingBytes).slice(0, 12)}.json`)
    else if (existing.status !== expectedReviewStatus && existing.status !== 'changes_required') {
      await rename(paths.spine_review, `${paths.spine_review}.status-${sha256(existingBytes).slice(0, 12)}.json`)
    }
    else if (existing.status === 'changes_required' && redispatchResolver) {
      await requestResolverRepair(redispatchResolver, { reviewPath: paths.spine_review, review: existing }, { runDir })
    }
  }
  if (!(await fileExists(paths.spine_review))) {
    await runSingleAgent(`spine-obligation-review-${featureId}`, reviewPrompt({ featureId, paths, digests, expectedReviewStatus }), paths.spine_review, {
      phaseId: 'phase2_5', runDir, agentName: 'qa-reviewer',
    })
  }
  const review = await readJson(paths.spine_review)
  if (review.status === 'changes_required' && redispatchResolver) {
    await requestResolverRepair(redispatchResolver, { reviewPath: paths.spine_review, review }, { runDir })
  }
  const failures = reviewFailures(review, digests, expectedReviewStatus)
  if (failures.length) throw new Error(`SPINE_REVIEW_RETURN: ${failures.join('; ')}`)
  await clearStall({ runDir, phaseId: SPINE_REVIEW_STALL_PHASE })
}

export async function prepareSpineCoverageReceipt({
  featureId, runDir, redispatchResolver, beforeReview,
  spinePath = join(runDir, 'coverage_spine.json'), receiptSpinePath = spinePath,
  bindingsPath = join(runDir, 'context', 'spine_obligation_bindings.json'),
  receiptBindingsPath = bindingsPath,
}) {
  const { paths, snapshot, artifacts, sourcePacket } = await loadArtifacts({
    runDir, spinePath, bindingsPath,
  })
  const spine = JSON.parse(artifacts.spine.bytes)
  const ledger = JSON.parse(artifacts.obligations.bytes)
  const bindings = JSON.parse(artifacts.bindings.bytes)
  const checked = validateSpineObligations({ obligationLedger: ledger, bindings, spine })
  if (!checked.ok && !checked.admissiblePendingClarification) throw new Error(`SPINE_COVERAGE_STALE: ${checked.hardFailures.join('; ')}`)
  const sourcePendingIds = sourcePendingObligations(sourcePacket.ledger).map((row) => row.obligation_id)
  const resolvedIds = new Set(await resolvedSourcePending({ runDir, artifacts, paths, ledger: sourcePacket.ledger }))
  const unresolvedSourceIds = sourcePendingIds.filter((id) => !resolvedIds.has(id))
  const unresolvedIds = [...new Set([...checked.pendingClarificationIds, ...unresolvedSourceIds])]
  const sourceAuthorityAccepted = sourcePacket.review.status === 'accepted' || unresolvedSourceIds.length === 0
  const status = checked.ok && sourceAuthorityAccepted && unresolvedIds.length === 0
    ? 'accepted'
    : 'pending_clarification'
  const expectedReviewStatus = status === 'accepted' ? 'accepted' : 'needs_clarification'
  const reviewRoles = Object.entries(artifacts).filter(([role]) => !['raw_decisions', 'clarification_coverage', 'source_resolution_review'].includes(role))
  const digests = Object.fromEntries(reviewRoles.map(([role, row]) => [`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`, sha256(row.bytes)]))
  await ensureSpineReview({ featureId, runDir, paths, digests, expectedReviewStatus, redispatchResolver, beforeReview })
  artifacts.spine_review = await relativeArtifact(runDir, paths.spine_review)
  const candidate = buildSpineCoverageReceipt({ featureId, artifacts, status, unresolvedObligationIds: unresolvedIds })
  const verified = await verifySpineCoverageReceipt({
    receipt: candidate, packetRoot: runDir, expectedFeatureId: featureId, requireAccepted: status === 'accepted',
  })
  if (!verified.ok) throw new Error(`SPINE_RECEIPT_SELF_VERIFY_FAILED: ${verified.failures.join('; ')}`)
  const finalPaths = status === 'accepted' ? { spine: receiptSpinePath, bindings: receiptBindingsPath } : {}
  return {
    ...candidate,
    dependencies: candidate.dependencies.map((row) => finalPaths[row.role]
      ? { ...row, path: finalPaths[row.role].slice(runDir.length + 1) }
      : row),
  }
}
