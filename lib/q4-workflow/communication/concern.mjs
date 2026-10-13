import { readRiskEvidence, correctRiskEvidence, reviewRiskEvidence } from '../risk/workflow.mjs'
import { validateSource } from '../progress/source.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'
import { validClock } from '../progress/contract.mjs'
import { inspectEvidence } from '../review/integrity.mjs'
import { canonicalJson, digestBytes, digestValue } from '../evidence/codec.mjs'
import { reviewFailure } from '../review/failure.mjs'
import { validateOperation } from './contract.mjs'
import { pendingAppend } from './persistence.mjs'

const kinds = { resolution: 'resolution-evidence', containment: 'containment-evidence',
  'residual-risk': 'authorized-risk-decision', reopening: 'contradictory-evidence' }
export async function decisionProof(decision, dependencies) {
  const { source, ...facts } = decision ?? {}
  if (!kinds[facts.type] || ![facts.decisionId, facts.actor, facts.description].every(meaningful) ||
    !validClock(facts.actualAt)) throw new Error('INVALID_CONCERN_DECISION')
  validateSource(facts, source)
  if (source.authority !== kinds[facts.type] || (actualInstant(facts.actualAt) &&
    Date.parse(facts.actualAt) > Date.parse(source.asOf))) throw new Error('INVALID_DECISION_AUTHORITY')
  if (facts.type === 'residual-risk' && (facts.authorized !== true || !meaningful(facts.owner) ||
    !Array.isArray(facts.limitations) || !facts.limitations.length || !facts.limitations.every(meaningful))) throw new Error('INVALID_RESIDUAL_RISK')
  const integrity = await inspectEvidence({ evidence: source.evidence }, dependencies.evidenceReader)
  if (!integrity.valid) throw new Error('STALE_EVIDENCE')
  return source.status === 'complete' && actualInstant(facts.actualAt)
}
export async function reviewAuthority(request, dependencies) {
  const authority = request.authority, facts = authority?.facts
  validateSource(facts, authority)
  if (authority.authority !== 'user-review' || authority.status !== 'complete' || facts.type !== 'user-review' ||
    facts.concernId !== request.id || facts.revisionId !== request.revisionId || facts.digest !== request.digest ||
    facts.reviewer !== request.reviewer || facts.actualAt !== request.reviewedAt ||
    !actualInstant(facts.actualAt) || Date.parse(facts.actualAt) > Date.parse(authority.asOf)) throw new Error('INVALID_REVIEW_AUTHORITY')
  const integrity = await inspectEvidence({ evidence: authority.evidence }, dependencies.evidenceReader)
  if (!integrity.valid) throw new Error('STALE_EVIDENCE')
}
export async function readConcern(id, dependencies = {}) {
  try {
    const result = await readRiskEvidence(id, dependencies)
    if (result.exitCode) return result
    if (result.aggregateKind !== 'risk-concern') throw new Error('IDENTITY_CONFLICT')
    const decision = result.snapshot.facts.communication?.decisions.at(-1)?.decision
    if (!decision) return { ...result, concernState: 'active', reopened: false }
    let proven = false
    try { proven = await decisionProof(decision, dependencies) }
    catch (error) {
      if (error.message !== 'STALE_EVIDENCE') throw error
      return { ...result, concernState: 'active', closureGap: 'Current decision evidence unverified', reopened: decision.type === 'reopening' }
    }
    if (decision.type === 'reopening') return { ...result, concernState: 'active', reopened: true }
    if (!proven || !result.integrity.valid) return { ...result, concernState: 'active', closureGap: 'Current decision evidence unverified' }
    if (decision.type === 'residual-risk') return { ...result, concernState: 'accepted-residual-risk', reopened: false }
    try {
      if (result.review.state !== 'accepted') throw new Error('INVALID_REVIEW_AUTHORITY')
      await reviewAuthority({ ...result.review, id, revisionId: result.resultRevisionId, digest: result.digest }, dependencies)
      return { ...result, concernState: decision.type === 'containment' ? 'contained' : 'resolved', reopened: false }
    } catch { return { ...result, concernState: 'active', closureGap: 'Exact sourced user review required' } }
  } catch (error) { return reviewFailure(error) }
}
function correctedSource(previous, facts, request) {
  const binding = { sourceId: request.sourceKey, resource: request.id, authority: 'composite-concern-evidence',
    asOf: request.recordedAt, facts }
  const content = canonicalJson(binding)
  return { ...binding, permitted: true, status: previous.source.status,
    evidence: [...previous.source.evidence, ...request.decision.source.evidence,
      { content, sanitized: true, sha256: digestBytes(content) }] }
}
export async function recordConcernDecision(request, dependencies = {}) {
  try {
    validateOperation(request)
    if (!dependencies.store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await dependencies.store.read(request.id)
    if (!saved || saved.kind !== 'risk-concern') throw new Error('IDENTITY_CONFLICT')
    const replay = saved.history.find(item => item.sourceKey === request.sourceKey)
    if (replay) {
      const transition = replay.snapshot.facts.communication?.decisions.at(-1)
      if (transition?.requestDigest !== digestValue(request)) throw new Error('SOURCE_CONFLICT')
      const current = await readConcern(request.id, dependencies)
      return { ...current, save: { ...current.save, replay: true } }
    }
    await decisionProof(request.decision, dependencies)
    const concern = await readConcern(request.id, dependencies), ref = request.concern
    if (concern.exitCode) return concern
    if (ref?.id !== request.id || ref.revisionId !== concern.resultRevisionId || ref.digest !== concern.digest ||
      ref.expectedRevision !== concern.headRevisionId || request.expectedRevision !== concern.headRevisionId ||
      digestValue(request.decision.concern) !== digestValue(ref)) throw new Error('STALE_REVIEW')
    const previous = concern.snapshot, decisions = previous.facts.communication?.decisions ?? []
    if (decisions.some(item => item.decision.decisionId === request.decision.decisionId)) throw new Error('SOURCE_CONFLICT')
    if (request.decision.type === 'reopening' && (!meaningful(request.decision.contradicts) ||
      !saved.history.some(item => item.revisionId === request.decision.contradicts &&
        ['resolution', 'containment', 'residual-risk'].includes(item.snapshot.facts.communication?.decisions.at(-1)?.decision.type)))) throw new Error('INVALID_CONTRADICTION')
    const facts = { ...previous.facts, communication: { originalSource: previous.facts.communication?.originalSource ?? previous.source,
      decisions: [...decisions, { decision: structuredClone(request.decision), requestDigest: digestValue(request), recordedAt: request.recordedAt }] } }
    const source = correctedSource(previous, facts, request)
    const corrected = await correctRiskEvidence({ id: request.id, expectedRevision: request.expectedRevision,
      revisionId: ref.revisionId, digest: ref.digest, sourceKey: request.sourceKey, actor: request.actor,
      recordedAt: request.recordedAt, actualAt: request.recordedAt, source: request.decision.source.sourceId,
      reason: request.decision.description, changes: { facts, source } }, dependencies)
    if (corrected.exitCode === 3) return pendingAppend({ id: request.id, kind: 'risk-concern',
      expectedRevision: request.expectedRevision, sourceKey: request.sourceKey, actor: request.actor,
      recordedAt: request.recordedAt, payload: { facts, source } }, corrected)
    return corrected.exitCode ? corrected : readConcern(request.id, dependencies)
  } catch (error) { return reviewFailure(error) }
}
export async function reviewConcernDecision(request, dependencies = {}) {
  try {
    validateOperation(request)
    await reviewAuthority(request, dependencies)
    const current = await readConcern(request.id, dependencies)
    if (current.exitCode) return current
    if (!current.snapshot.facts.communication?.decisions.length) throw new Error('INVALID_CONCERN_DECISION')
    const result = await reviewRiskEvidence(request, dependencies)
    return result.exitCode ? result : { ...await readConcern(request.id, dependencies), save: result.save }
  } catch (error) { return reviewFailure(error) }
}
export const reopenConcern = (request, dependencies) => request?.decision?.type === 'reopening' ?
  recordConcernDecision(request, dependencies) : Promise.resolve(reviewFailure(new Error('INVALID_CONTRADICTION')))
