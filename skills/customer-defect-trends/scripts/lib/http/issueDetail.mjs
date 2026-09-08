import { publicDecision } from '../classification/readerState.mjs'
import { gistStillMatchesSanitizer } from '../sanitize/gist.mjs'

const LEFTOVER_RE = /\bINC\d+\b|\bSN\d+\b|microstrategy\.service-now\.com/i

const copyList = (value) => [...(value ?? [])]

const displayNames = (indexEntry) =>
  (indexEntry?.customers ?? [])
    .filter((name) => typeof name === 'string')
    .map((name) => name.trim())
    .filter((name) => name.length > 0 && !LEFTOVER_RE.test(name))

export const jiraUrlFor = (key, jiraBrowseBase) => {
  const path = `/browse/${key}`
  if (!jiraBrowseBase) return path
  return `${String(jiraBrowseBase).replace(/\/$/, '')}${path}`
}

const publicGist = (gist, indexEntry) => {
  if (typeof gist !== 'string' || gist.length === 0) return null
  const names = (indexEntry?.customers ?? []).filter((name) => typeof name === 'string')
  return gistStillMatchesSanitizer(gist, { names }) ? null : gist
}

export function issueDetail(record, indexEntry, options = {}) {
  if (record == null) return { error: 'not_found' }
  return {
    key: record.key,
    project: record.project,
    defectRelease: record.defectRelease,
    reportBuild: typeof record.reportBuild === 'string' ? record.reportBuild : '',
    escalated: record.escalated,
    regression: record.regression,
    issueCategory: record.issueCategory,
    deliverySurface: copyList(record.deliverySurface),
    capability: copyList(record.capability),
    rcaClass: record.rcaClass,
    rcaGist: publicGist(record.rcaGist, indexEntry),
    created: record.created,
    firstToDoneAt: record.firstToDoneAt,
    statusCategory: record.statusCategory,
    affectedCustomersText: displayNames(indexEntry).join(', '),
    hasServiceNowCase: indexEntry?.hasServiceNowCase === true,
    jiraUrl: jiraUrlFor(record.key, options.jiraBrowseBase),
    decision: publicDecision(record.decision),
  }
}
