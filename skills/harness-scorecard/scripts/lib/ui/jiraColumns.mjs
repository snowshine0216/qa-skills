// The Jira display columns every defect and feature table shows (SPEC-nft-authentic §4.8). Pure.
// Text is passed through as stored; the page escapes it on render.
const KEY = /^([A-Z][A-Z0-9_]+)-\d+$/

// Release is a list column: a defect fixed in 26.12 and 26.13 matches either filter. A copy, so
// the stored row is never handed out.
const releasesOf = (fixVersions) => (Array.isArray(fixVersions) ? [...fixVersions] : [])

const labelsOf = (labels) => (Array.isArray(labels) ? labels : [])

// Unassigned only when Jira said the assignee is null; a row read before the display fields
// (undefined) or no row at all is unknown (null), shown as a dash.
const assigneeOf = (facts) => {
  if (facts.assignee === null) return 'Unassigned'
  return facts.assignee || null
}

// An ISO instant or day → its YYYY-MM-DD day; anything else → null.
const DAY = /^\d{4}-\d{2}-\d{2}/
const dayOf = (value) => (typeof value === 'string' && DAY.test(value) ? value.slice(0, 10) : null)

// row: a defect row (or undefined when the ledger has none for the key). created and updated
// order the defect tables, newest update first (SPEC-data-accuracy §4.6); a row read before
// updated was fetched has none, so the table falls back to created.
export const defectColumns = (row) => {
  if (!row) return { summary: null, project: null, release: [], assignee: null, labels: [], created: null, updated: null }
  const facts = row.facts ?? {}
  return {
    summary: facts.summary ?? null,
    project: row.project ?? null,
    release: releasesOf(facts.fixVersions),
    assignee: assigneeOf(facts),
    labels: labelsOf(facts.labels),
    created: dayOf(facts.created) ?? dayOf(row.date),
    updated: dayOf(facts.updated),
  }
}

// key: the feature key; row: its `feature` lane row, or undefined before the feature fetch.
export const featureColumns = (key, row) => {
  if (!row) return { summary: null, project: KEY.exec(key)?.[1] ?? null, release: [], assignee: null, status: null, labels: [] }
  const facts = row.facts ?? {}
  return {
    summary: facts.summary ?? null,
    project: facts.project ?? row.project ?? null,
    release: releasesOf(facts.fixVersions),
    assignee: assigneeOf(facts),
    status: facts.status ?? null,
    labels: labelsOf(facts.labels),
  }
}
