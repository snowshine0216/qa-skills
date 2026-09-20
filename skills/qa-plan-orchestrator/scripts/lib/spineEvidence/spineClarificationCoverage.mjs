import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { clarificationSubjectMatches, exactSourceRefs } from './clarificationScope.mjs'
import { applicabilityDecisionValue } from './applicabilityDecisionEffect.mjs'

export const spineClarificationCoveragePath = (runDir) => join(runDir, 'context', 'spine_clarification_coverage.json')

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function pendingSpineObligations(runDir) {
  const context = join(runDir, 'context')
  const receipt = readJson(join(context, 'spine_coverage_receipt.json'), null)
  if (receipt?.status !== 'pending_clarification') return []
  const ledger = readJson(join(context, 'spine_source_obligations.json'), { obligations: [] })
  const byId = new Map((ledger.obligations ?? []).map((row) => [row.obligation_id, row]))
  return (receipt.unresolved_obligation_ids ?? []).map((id) => ({
    obligation_id: id,
    implicated_property: byId.get(id)?.implicated_property ?? null,
    coverage_coordinates: byId.get(id)?.coverage_coordinates ?? [],
    source_refs: byId.get(id)?.source_refs ?? [],
    required_client_journey: byId.get(id)?.required_client_journey ?? null,
  }))
}

export function coverageAccountsFor(coverage, pending) {
  const pendingIds = new Set((pending ?? []).map((row) => row.obligation_id))
  const covered = new Set((coverage?.mappings ?? []).map((row) => row.obligation_id))
  return [...pendingIds].every((id) => covered.has(id))
}

export function validateSpineClarificationCoverage({ coverage, pending, packet }) {
  const questions = new Map((packet?.items ?? []).map((row) => [row.question_id, row]))
  const byId = new Map((coverage?.mappings ?? []).map((row) => [row.obligation_id, row]))
  const authority = coverage?.authority ?? {}
  const failures = (pending ?? []).flatMap((obligation) => {
    const id = obligation.obligation_id
    const row = byId.get(id)
    if (!row) return [`pending spine obligation is unmapped: ${id}`]
    if (row.disposition === 'question' && !questions.has(row.question_id)) return [`pending spine obligation ${id} names missing question ${row.question_id}`]
    if (row.disposition === 'question' && !clarificationSubjectMatches(questions.get(row.question_id), obligation)) {
      return [`pending spine obligation ${id} has mismatched question scope`]
    }
    if (row.disposition === 'accepted_decision' && !acceptedDecision(authority.decisions, row, obligation)) {
      return [`pending spine obligation ${id} lacks current accepted decision scope`]
    }
    if (row.disposition === 'source_resolution' && !reviewedSourceResolution({ row, obligation, authority })) {
      return [`pending spine obligation ${id} lacks current reviewed source resolution`]
    }
    if (!['question', 'accepted_decision', 'source_resolution'].includes(row.disposition)) return [`pending spine obligation ${id} has invalid disposition`]
    return []
  })
  return { ok: failures.length === 0, failures }
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
}

function refsMatch(actual, expected) {
  return exactSourceRefs(actual, expected)
}

function journeyMatches(row, obligation) {
  return JSON.stringify(stable(row.required_client_journey ?? null))
    === JSON.stringify(stable(obligation.required_client_journey ?? null))
}

function acceptedDecision(decisions, row, obligation) {
  const decision = decisions?.[row.decision_id]
  const applicabilityValid = decision?.implicated_property !== 'applicability' || applicabilityDecisionValue(decision) !== null
  return Boolean(row.decision_id && decision?.status === 'accepted' && decision.question_id === row.decision_id
    && applicabilityValid && clarificationSubjectMatches(decision, obligation))
}

function reviewedSourceResolution({ row, obligation, authority }) {
  const reviewStatus = authority.spineReview?.status === 'accepted'
    || (authority.allowPendingSourceResolution && authority.spineReview?.status === 'needs_clarification')
  const reviewIdentity = row.spine_review_sha256 === authority.spineReviewSha256
    || row.spine_review_sha256 === authority.sourceResolutionReviewSha256
  return reviewStatus && reviewIdentity
    && refsMatch(row.source_refs, obligation.source_refs)
    && journeyMatches(row, obligation)
}

export function resolvedSpineClarificationObligations({ coverage, pending, decisions, spineReview, spineReviewSha256,
  sourceResolutionReviewSha256 = null, allowPendingSourceResolution = false }) {
  const byId = new Map((coverage?.mappings ?? []).map((row) => [row.obligation_id, row]))
  const authority = { decisions: decisions ?? {}, spineReview, spineReviewSha256,
    sourceResolutionReviewSha256, allowPendingSourceResolution }
  const resolvedIds = []
  const failures = []
  for (const obligation of pending ?? []) {
    const row = byId.get(obligation.obligation_id)
    const decisionId = row?.disposition === 'question' ? row.question_id : row?.decision_id
    const effective = decisionId ? { ...row, disposition: 'accepted_decision', decision_id: decisionId } : row
    const resolved = effective?.disposition === 'accepted_decision'
      ? acceptedDecision(authority.decisions, effective, obligation)
      : effective?.disposition === 'source_resolution' && reviewedSourceResolution({ row: effective, obligation, authority })
    if (resolved) resolvedIds.push(obligation.obligation_id)
    else failures.push(`pending spine obligation remains unresolved: ${obligation.obligation_id}`)
  }
  return { ok: failures.length === 0, resolvedIds, failures }
}

export function validateSpineClarificationResolutionRequest({ coverage, pending }) {
  const byId = new Map((pending ?? []).map((row) => [row.obligation_id, row]))
  const failures = (coverage?.mappings ?? []).flatMap((row) => {
    if (row.disposition !== 'source_resolution') return []
    const obligation = byId.get(row.obligation_id)
    if (!obligation || !refsMatch(row.source_refs, obligation.source_refs) || !journeyMatches(row, obligation)) {
      return [`source resolution scope mismatch: ${row.obligation_id}`]
    }
    return []
  })
  return { ok: failures.length === 0, failures }
}

function loadAuthority(runDir) {
  const reviewPath = join(runDir, 'context', 'spine_obligation_review.json')
  const reviewBytes = existsSync(reviewPath) ? readFileSync(reviewPath) : null
  return {
    decisions: readJson(join(runDir, 'clarification', 'decisions.json'), {}),
    spineReview: reviewBytes ? JSON.parse(reviewBytes) : null,
    spineReviewSha256: reviewBytes ? createHash('sha256').update(reviewBytes).digest('hex') : null,
  }
}

export function loadSpineClarificationCoverage(runDir) {
  const coverage = readJson(spineClarificationCoveragePath(runDir), null)
  return coverage ? { ...coverage, authority: loadAuthority(runDir) } : null
}
