import { canonicalJson } from '../canonical-json.mjs'
import { deepFreeze } from '../observation/schema.mjs'
import { sha256 } from '../sha256.mjs'
import { processorsOf } from '../view/processed.mjs'
import { decideProposal } from './decision.mjs'
import { generationKey, mergeGeneration } from './generations.mjs'
import {
  anyMatchCorrectness, applyConfidenceTransform, cohortKey, CONFIDENCE_THRESHOLD, groupBy,
  MINIMUM_LOWER_BOUND, oneSidedPrecisionLowerBound,
} from './precision.mjs'

const topCandidate = (ranking) => ranking?.status === 'valid' ? ranking.candidates?.[0] ?? null : null

const defaultPolicy = (row) => ({
  escalated: row.escalated === true,
  unscheduled: typeof row.unscheduled === 'boolean' ? row.unscheduled : true,
  alreadyProcessed: processorsOf(row).length > 0,
  issueFingerprint: row.issueFingerprint ?? null,
  versionBundleId: row.versionBundleId ?? null,
  existingDecision: null,
  deterministicConflict: false,
  structuredOutputValid: row.ranking?.status !== 'invalid',
  evidenceComplete: row.ranking?.reason !== 'missing_evidence',
  requestedProvider: 'codex',
  observedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  observedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
  observedReasoning: 'medium',
  timeout: false,
  retryExhausted: false,
  budgetReason: null,
  terminal: true,
  ...row.policy,
})

const scoreRow = (row, transform) => {
  const top = topCandidate(row.ranking)
  const rawScore = typeof top?.rawScore === 'number' && Number.isFinite(top.rawScore) ? top.rawScore : null
  return { row, top, rawScore, proposalConfidence: applyConfidenceTransform(rawScore, transform) }
}

const correctnessOf = (scored) => anyMatchCorrectness({
  proposedAccountId: scored.top?.accountId,
  processedBy: scored.row.processedBy,
  processingEvidenceStatus: scored.row.processingEvidenceStatus,
})

const acceptedSetOf = (scoredRows) => {
  const accepted = scoredRows.filter((row) => row.top && row.proposalConfidence >= CONFIDENCE_THRESHOLD)
  const decided = accepted.map(correctnessOf).filter((value) => value === true || value === false)
  const correctCount = decided.filter(Boolean).length
  const lowerBound = oneSidedPrecisionLowerBound(correctCount, decided.length)
  return {
    size: accepted.length,
    decidedCount: decided.length,
    correctCount,
    precision: decided.length ? correctCount / decided.length : null,
    lowerBound,
    passesGate: lowerBound != null && lowerBound >= MINIMUM_LOWER_BOUND,
  }
}

const toOutputRow = (scored, decision, filtered) => ({
  ...scored.row,
  rawScore: scored.rawScore,
  proposalConfidence: scored.proposalConfidence,
  decision,
  proposalCorrectness: anyMatchCorrectness({
    proposedAccountId: decision.proposedQePOC?.accountId,
    processedBy: filtered.processedBy,
    processingEvidenceStatus: filtered.processingEvidenceStatus,
  }),
})

const calibrateCohort = (rows, transform) => {
  const generations = groupBy(rows, generationKey).map(mergeGeneration)
  const acceptedSet = acceptedSetOf(generations.map((row) => scoreRow(row, transform)))
  const outputRows = rows.map((row) => {
    const scored = scoreRow(row, transform)
    const filtered = mergeGeneration([row])
    return toOutputRow(scored, decideProposal({
      ranking: scored.row.ranking,
      confidence: scored.proposalConfidence,
      lowerBound: acceptedSet.lowerBound,
      policy: defaultPolicy(scored.row),
    }), filtered)
  })
  const first = rows[0] ?? {}
  return {
    versionBundleId: first.versionBundleId ?? null,
    cohortId: first.cohortId ?? null,
    asOfCutoff: first.asOfCutoff ?? null,
    transformVersion: transform?.version ?? null,
    transformHash: transform ? sha256(canonicalJson(transform)) : null,
    threshold: CONFIDENCE_THRESHOLD,
    minimumLowerBound: MINIMUM_LOWER_BOUND,
    rawScoresPresentedAsProbabilities: false,
    acceptedSet,
    rows: outputRows,
  }
}

export const calibrateConfidence = ({ evaluation, transform } = {}) => {
  const resolved = transform ?? evaluation?.transform ?? null
  return deepFreeze({
    rawScoresPresentedAsProbabilities: false,
    crossCohortPoolCount: 0,
    cohorts: groupBy(evaluation?.rows, cohortKey).map((rows) => calibrateCohort(rows, resolved)),
  })
}
