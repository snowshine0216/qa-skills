import { createNoProgressSnapshot, snapshotId, isSnapshotId, validSnapshot } from './schema.mjs'
import { deriveTriageSummaries } from '../lifecycle/summaries.mjs'
import { isOperationalMember } from '../source/sourceMembership.mjs'
import { isLiveUnscheduledOverlayExcluded } from '../source-policy.mjs'
import { reviewFieldsOf } from '../notification/reminder/reviewFields.mjs'

export const REMINDER_SCHEMA = 'customer-defect-triage/reminder-snapshot/v1'
export const createReminderSnapshot = ({ projection, kind = 'reminder' }) => {
  const noProgress = createNoProgressSnapshot({ projection, kind })
  const eligible = projection.rows.filter((row) => isOperationalMember(row)
    && !isLiveUnscheduledOverlayExcluded(row) && row.movedOutOfScope !== true
    && row.inTriage !== false && row.status?.statusCategory?.key !== 'done'
    && (!row.scopeAssessment || row.scopeAssessment.verdict === 'in-scope'))
  const keys = new Set(deriveTriageSummaries(eligible)['Unscheduled · Needs human review'].issueKeys)
  const humanReview = eligible.filter((row) => keys.has(row.issueKey))
    .map((row) => reviewFieldsOf(row, projection.jiraBaseUrl))
    .toSorted((a, b) => a.issueKey.localeCompare(b.issueKey, undefined, { numeric: true }))
  const body = { schemaVersion: REMINDER_SCHEMA, kind, asOf: noProgress.asOf,
    sourceRevision: noProgress.sourceRevision, noProgress, humanReview }
  return { ...body, id: snapshotId(body) }
}
const validReviewRow = (row) => row && typeof row.issueKey === 'string'
  && (row.summary === null || typeof row.summary === 'string')
  && ['jiraUrl', 'label', 'title'].every((key) => typeof row[key] === 'string')
  && Array.isArray(row.facts) && row.facts.every((fact) => typeof fact.title === 'string' && typeof fact.value === 'string')
export const validReminderSnapshot = (value) => {
  if (value?.schemaVersion !== REMINDER_SCHEMA || !validSnapshot(value.noProgress)
    || !['hourly', 'reminder'].includes(value.kind) || value.asOf !== value.noProgress.asOf
    || value.sourceRevision !== value.noProgress.sourceRevision
    || !Array.isArray(value.humanReview) || !value.humanReview.every(validReviewRow)) return false
  const { id, ...body } = value
  return isSnapshotId(id) && id === snapshotId(body)
}
export const noProgressSection = (snapshot) => snapshot.noProgress
  ? { ...snapshot.noProgress, id: snapshot.id } : snapshot
