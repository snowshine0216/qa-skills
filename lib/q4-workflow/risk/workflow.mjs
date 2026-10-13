import { actualInstant } from '../review/contract.mjs'
import { readLinkedFc } from '../progress/fc.mjs'
import { validateConcern } from './contract.mjs'
import { validateProgress } from '../progress/contract.mjs'
import { impactTriggers } from './impact.mjs'
import { projectAge } from './aging.mjs'
import { validateSource } from '../progress/source.mjs'
import { readRiskEvidence } from './review.mjs'
export { readRiskEvidence, reviewRiskEvidence, correctRiskEvidence } from './review.mjs'
import { reviewFailure } from '../review/failure.mjs'
async function record(request, kind, { store } = {}) {
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('INVALID_CONTRACT')
    if (!store?.append) throw new Error('MISSING_DEPENDENCY')
    if ((request.apiVersion !== undefined && request.apiVersion !== 'q4-workflow/v1') ||
      (request.schema !== undefined && request.schema !== 'q4-workflow-evidence/v1')) throw new Error('UNSUPPORTED_SCHEMA')
    request = structuredClone(request)
    kind === 'risk-concern' ? validateConcern(request.facts, request.id) : validateProgress(request.facts, request.id)
    validateSource(request.facts, request.source)
    const saved = await store.append({ id: request.id, kind, expectedRevision: request.expectedRevision,
      sourceKey: request.sourceKey, actor: request.actor, recordedAt: request.recordedAt,
      payload: { facts: request.facts, source: request.source } })
    return { ...saved, apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'saved', save: saved.receipt }
  } catch (error) { return reviewFailure(error) }
}
export const recordConcern = (request, dependencies) => record(request, 'risk-concern', dependencies)
export const recordProgress = (request, dependencies) => record(request, 'progress-event', dependencies)
export async function projectRisk(id, { store, now, evidenceReader, cutoff, revision } = {}) {
  try {
    if (!actualInstant(now)) throw new Error('INVALID_CONTRACT')
    const concern = await readRiskEvidence(id, { store, evidenceReader, cutoff, revision })
    if (concern.exitCode !== 0) return concern
    if (concern.aggregateKind !== 'risk-concern') throw new Error('IDENTITY_CONFLICT')
    const progress = await Promise.all(concern.snapshot.facts.coverage.progressIds.map(id => readRiskEvidence(id, { store, evidenceReader, cutoff })))
    const fcEvidence = await readLinkedFc(progress, concern, { store, evidenceReader, cutoff })
    const aging = fcEvidence.some(item => item && !item.qualified) ? { state: 'unknown', reason: 'Linked FC revision, review or evidence unverified' } : projectAge(concern, progress, now)
    const triggers = [...impactTriggers(concern, now), ...(aging.stalled === true ? ['stalled-progress'] : [])]
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, id, review: concern.review, aging, fcEvidence: fcEvidence.filter(Boolean), historical: Boolean(cutoff || revision),
      coverage: concern.snapshot.facts.coverage, sourceAsOf: concern.snapshot.source.asOf,
      concern, progress, gaps: ['Supplied snapshots establish only their retained scope',
        'Actual principal entitlement not verified by supplied snapshots', 'Verified holiday, leave and release calendar coverage unavailable',
        ...(aging.state === 'unknown' ? [aging.reason] : [])],
      reviewRequested: aging.state === 'unknown' || concern.review.state !== 'accepted',
      triggers,
      risk: triggers.length ? 'flagged' : aging.state === 'unknown' ? 'unknown' : 'no-qualifying-risk' }
  } catch (error) { return reviewFailure(error) }
}
