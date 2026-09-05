const LEFTOVER_RE = /\bINC\d+\b|\bSN\d+\b|microstrategy\.service-now\.com/i

const copyList = (value) => [...(value ?? [])]

const displayNames = (indexEntry) =>
  (indexEntry?.customers ?? [])
    .filter((name) => typeof name === 'string')
    .map((name) => name.trim())
    .filter((name) => name.length > 0 && !LEFTOVER_RE.test(name))

const jiraUrlFor = (key, jiraBrowseBase) => {
  const path = `/browse/${key}`
  if (!jiraBrowseBase) return path
  return `${String(jiraBrowseBase).replace(/\/$/, '')}${path}`
}

export function issueDetail(record, indexEntry, options = {}) {
  if (record == null) return { error: 'not_found' }
  return {
    key: record.key,
    project: record.project,
    defectRelease: record.defectRelease,
    escalated: record.escalated,
    regression: record.regression,
    issueCategory: record.issueCategory,
    deliverySurface: copyList(record.deliverySurface),
    capability: copyList(record.capability),
    rcaClass: record.rcaClass,
    rcaGist: record.rcaGist ?? null,
    created: record.created,
    firstToDoneAt: record.firstToDoneAt,
    statusCategory: record.statusCategory,
    affectedCustomersText: displayNames(indexEntry).join(', '),
    hasServiceNowCase: indexEntry?.hasServiceNowCase === true,
    jiraUrl: jiraUrlFor(record.key, options.jiraBrowseBase),
  }
}
