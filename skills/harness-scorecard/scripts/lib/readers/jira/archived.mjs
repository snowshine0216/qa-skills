// Archived detection from seen keys (METRICS-CATALOG §6a). Pure.
// Only a COMPLETE AI-label search produces fetch candidates; the by-key fetch decides.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { AI_LABELS, KEY_RE } from './query.mjs'

export const ARCHIVE_FETCH_FIELDS = 'labels,created,status,archiveddate'

// QAC- keys link PRs to TCs and are never defects (owner decision 4).
const isDefectKey = (key) => typeof key === 'string' && KEY_RE.test(key) && !key.startsWith('QAC-')

export const normalizeSeenKeys = (seenKeys) =>
  [...new Set((seenKeys ?? []).map((entry) => (typeof entry === 'string' ? entry : entry?.key)).filter(isDefectKey))]

export const missingSeenKeys = (seenKeys, listedKeys, searchStatus) =>
  searchStatus === 'complete' ? seenKeys.filter((key) => !listedKeys.has(key)) : []

const OBSERVATION_BY_STATUS = { complete: 'missing-from-complete-search', partial: 'missing-from-partial-search', error: 'search-failed' }
export const searchObservation = (status) => ({ kind: OBSERVATION_BY_STATUS[status] ?? 'search-failed' })

const presentResult = (body) => {
  const fields = body?.fields ?? {}
  if (fields.archiveddate) return 'archived'
  return (fields.labels ?? []).some((label) => AI_LABELS.includes(label)) ? 'present-with-label' : 'present-without-label'
}

// fetch: { ok, body } | { ok: false, code }. Returns a seen-key observation, or null when the
// fetch failed for a reason that says nothing about the issue (network, auth, timeout).
export const classifyFetch = (fetch, projectReadable) => {
  if (fetch.ok) return { kind: 'fetched', result: presentResult(fetch.body) }
  if (fetch.code === 'NOT_FOUND') return { kind: 'fetched', result: 'unreadable', projectReadable }
  return null
}

export const isArchived = (observation) =>
  observation?.result === 'archived' || (observation?.result === 'unreadable' && observation.projectReadable === true)

const UNKNOWN_FACTS = {
  issuetype: null, status: null, statusCategory: null, resolution: null, resolutiondate: null, created: null,
  labels: null, fixVersions: null, parent: null, links: [], featureKeys: [], qaOwnerSet: null, affectedCustomersSet: null,
  reopenedAt: null, workflow: null, aiClaimed: null, onOwnedFeature: null, summary: null, assignee: null,
}

// The issue can no longer be read, so only `archived` is known; the coordinator merges this onto
// the key's last stored revision (factsComplete: false says so).
export const archivedRow = (key, observation, readAt) => {
  const facts = { ...UNKNOWN_FACTS, mergedPrs: 0, archived: true, archiveObservation: observation.result, factsComplete: false }
  return {
    id: rowId('defect', key), lane: 'defect', date: readAt.slice(0, 10), project: key.split('-')[0],
    view: null, job: null, model: null, facts,
    source: { kind: 'jira-issue', ref: `jira:${key}`, hash: null, readAt },
  }
}
