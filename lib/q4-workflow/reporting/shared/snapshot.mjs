import { assertProfileSnapshot } from './profile.mjs'
import { validateMonthlySnapshot } from '../monthly/semantics.mjs'
import { digestBytes, digestValue } from '../../evidence/codec.mjs'
import { assertJsonValue } from '../../evidence/values.mjs'
import { assertSafeContent } from '../../evidence/safety.mjs'
import { actualInstant } from '../../review/contract.mjs'
import { GOALS } from '../../goals/catalog.mjs'
import { requireReport, validateReference } from './contract.mjs'

function validateFields(snapshot, id) {
  requireReport(snapshot?.domainVersion === 'q4-report/v1' && snapshot.reportId === id &&
    ['awaiting-authoring', 'draft'].includes(snapshot.phase), 'INVALID_REPORT_SNAPSHOT')
  requireReport(actualInstant(snapshot.asOf) && actualInstant(snapshot.preparedAt) &&
    snapshot.period?.timezone === 'Asia/Shanghai' && snapshot.period.boundary === 'half-open', 'INVALID_REPORT_SNAPSHOT')
  requireReport(snapshot.projection?.goals?.length === 6 && GOALS.every(([goalId, name]) =>
    snapshot.projection.goals.some(goal => goal.id === goalId && goal.name === name)), 'INVALID_REPORT_SNAPSHOT')
  requireReport(Array.isArray(snapshot.projection.bindings) && snapshot.projection.bindings.length > 0, 'INVALID_REPORT_SNAPSHOT')
  snapshot.projection.bindings.forEach(validateReference)
}
function validateDigests(snapshot, profile) {
  requireReport(snapshot.sourceSetDigest === digestValue(snapshot.projection.bindings), 'INVALID_REPORT_SNAPSHOT')
  const binding = { reportId: snapshot.reportId, period: snapshot.period, asOf: snapshot.asOf, sourceSetDigest: snapshot.sourceSetDigest }
  requireReport(snapshot.requestDigest === digestValue({ authoringBinding: binding, projection: snapshot.projection,
    preparedAt: snapshot.preparedAt }) && digestValue(snapshot.authoringBinding) === digestValue({ ...binding,
    requestDigest: snapshot.requestDigest }), 'INVALID_REPORT_SNAPSHOT')
  if (snapshot.phase === 'awaiting-authoring') {
    requireReport(snapshot.documents === null, 'INVALID_REPORT_SNAPSHOT')
    return
  }
  requireReport(snapshot.documents && snapshot.documentSetDigest === digestValue(snapshot.documents), 'INVALID_REPORT_SNAPSHOT')
  requireReport([profile.main, 'detail'].every(kind => typeof snapshot.documents[kind]?.markdown === 'string' &&
    snapshot.documents[kind].sha256 === digestBytes(snapshot.documents[kind].markdown)), 'INVALID_REPORT_SNAPSHOT')
}
export function validateReportSnapshot(snapshot, id, selector = 'weekly') {
  const profile = assertProfileSnapshot(snapshot, selector)
  assertJsonValue(snapshot); assertSafeContent(snapshot)
  validateFields(snapshot, id)
  validateDigests(snapshot, profile)
  if (profile.selector === 'monthly') validateMonthlySnapshot(snapshot)
  return structuredClone(snapshot)
}
