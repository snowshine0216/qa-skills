import { createNoProgressSnapshot, snapshotId, isSnapshotId, validSnapshot } from './schema.mjs'
import { needsSchedulingAttention } from '../view/scheduling.mjs'
import { reviewFieldsOf } from '../notification/reminder/reviewFields.mjs'

export const REMINDER_SCHEMA = 'customer-defect-triage/reminder-snapshot/v1'
export const createReminderSnapshot = ({ projection, kind = 'reminder' }) => {
  const noProgress = createNoProgressSnapshot({ projection, kind })
  const humanReview = projection.rows.filter(needsSchedulingAttention)
    .map((row) => reviewFieldsOf(row, projection.jiraBaseUrl))
    .toSorted((a, b) => a.issueKey.localeCompare(b.issueKey, undefined, { numeric: true }))
  const body = { schemaVersion: REMINDER_SCHEMA, kind, asOf: noProgress.asOf,
    sourceRevision: noProgress.sourceRevision, noProgress, humanReview }
  return { ...body, id: snapshotId(body) }
}
const validReviewRow = (row) => row && typeof row.issueKey === 'string'
  && (row.summary === null || typeof row.summary === 'string')
  && ['jiraUrl', 'label', 'title'].every((key) => typeof row[key] === 'string')
  && (row.schedulingKind === undefined || ['ai-proposed', 'human-review'].includes(row.schedulingKind))
  && (row.schedulingExplanation === undefined || typeof row.schedulingExplanation === 'string')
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
