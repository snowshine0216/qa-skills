import rosterDocument from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { loadLiveEligibleRoster, toPresentationRoster } from '../owner/liveRoster.mjs'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { noProgressAsOf, noProgressLifecycle, noProgressRows } from '../lifecycle/noProgress.mjs'
import { labelProcessorsOf, validLabelProcessors } from './labelProcessors.mjs'
import { buildTriageRow } from '../view/row.mjs'

export const SNAPSHOT_SCHEMA = 'customer-defect-triage/no-progress-snapshot/v1'
export const UNASSIGNED = 'unassigned'
const knownQes = toPresentationRoster(loadLiveEligibleRoster(rosterDocument))
export const snapshotId = (value) => sha256(canonicalJson(value))
export const isSnapshotId = (id) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)

export const responsibleQeOf = (row) => {
  const match = knownQes.find((item) => item.accountId === row.currentAssignee?.accountId)
  return match ? { accountId: match.accountId,
    displayName: row.currentAssignee.displayName || match.displayName } : null
}

const completeLifecycle = (row, asOf) => {
  const lifecycle = noProgressLifecycle(row, asOf)
  if (!lifecycle) return true
  if (!row.sourceHistory?.length && typeof row.inTriage !== 'boolean') return false
  const open = lifecycle.open ?? (lifecycle.enteredAt != null && lifecycle.exitedAt == null)
  return !open || Number.isFinite(Date.parse(lifecycle.lastMeaningfulProgressAt))
}

const snapshotRowOf = (row, projection) => {
  const view = buildTriageRow(row, projection.jiraBaseUrl)
  const currentAssignee = view.currentAssignee && {
    accountId: view.currentAssignee.accountId,
    displayName: view.currentAssignee.displayName,
  }
  return {
    issueKey: view.issueKey,
    summary: view.summary,
    jiraUrl: view.jiraUrl,
    currentAssignee,
    responsibleQe: responsibleQeOf(row),
    labelProcessors: labelProcessorsOf(row.labels),
    lastMeaningfulProgressAt: row.lastMeaningfulProgressAt,
    inactivityDays: row.inactivityDays,
  }
}

export const createNoProgressSnapshot = ({ projection, kind = 'hourly' }) => {
  const asOf = noProgressAsOf(projection)
  if (!Number.isFinite(Date.parse(asOf)) || projection?.health?.status !== 'ok'
    || projection?.completeness?.complete === false || projection?.completeness?.valid === false
    || projection?.completeness?.candidatePublishable === false
    || projection?.partial === true || !Array.isArray(projection.rows)) throw new Error('complete_projection_required')
  if (!projection.rows.every((row) => row.issueKey && completeLifecycle(row, asOf))
    || new Set(projection.rows.map((row) => row.issueKey)).size !== projection.rows.length) {
    throw new Error('complete_lifecycle_required')
  }
  const rows = noProgressRows(projection).map((row) => snapshotRowOf(row, projection))
    .toSorted((a, b) => Date.parse(a.lastMeaningfulProgressAt) - Date.parse(b.lastMeaningfulProgressAt)
    || a.issueKey.localeCompare(b.issueKey))
  const body = { schemaVersion: SNAPSHOT_SCHEMA, kind, asOf,
    sourceRevision: projection.revision ?? projection.health.revision ?? null, rows }
  return { ...body, id: snapshotId(body) }
}

const textOrNull = (value) => value === null || typeof value === 'string'
const personValid = (value, requiredName = false) => value === null || (
  typeof value === 'object' && typeof value.accountId === 'string' && value.accountId.length > 0
  && (requiredName ? typeof value.displayName === 'string' && value.displayName.length > 0
    : textOrNull(value.displayName))
)
const snapshotRowKeys = ['currentAssignee', 'inactivityDays', 'issueKey', 'jiraUrl',
  'lastMeaningfulProgressAt', 'responsibleQe', 'summary']
const validRowKeys = (row) => {
  const keys = Object.keys(row).filter((key) => key !== 'labelProcessors').toSorted()
  return JSON.stringify(keys) === JSON.stringify(snapshotRowKeys)
    && (!Object.hasOwn(row, 'labelProcessors') || validLabelProcessors(row.labelProcessors))
}
const snapshotRowValid = (row) => Boolean(row && typeof row === 'object'
  && validRowKeys(row)
  && typeof row.issueKey === 'string' && row.issueKey.length > 0
  && textOrNull(row.summary) && typeof row.jiraUrl === 'string' && row.jiraUrl.length > 0
  && personValid(row.currentAssignee) && personValid(row.responsibleQe, true)
  && Number.isInteger(row.inactivityDays) && row.inactivityDays >= 14
  && Number.isFinite(Date.parse(row.lastMeaningfulProgressAt)))

export const validSnapshot = (value) => {
  if (value?.schemaVersion !== SNAPSHOT_SCHEMA || !['hourly', 'reminder'].includes(value.kind)
    || !Number.isFinite(Date.parse(value.asOf)) || !(value.sourceRevision === null || typeof value.sourceRevision === 'string')
    || !Array.isArray(value.rows) || !value.rows.every(snapshotRowValid)) return false
  const { id, ...body } = value
  return isSnapshotId(id) && id === snapshotId(body)
}
