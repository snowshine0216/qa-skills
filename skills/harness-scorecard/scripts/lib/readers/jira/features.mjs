// Feature rows (spec §4.8): the features the plan, run and author lanes name, with display facts
// only (summary, assignee, releases, status, labels). Pure. Features are not defects: the
// `feature` lane is for tables and filters, and no metric reads it.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { NO_FEATURE, featuresOf } from '../../metrics/dims.mjs'
import { assigneeName, fieldName, summaryText, versionNames } from './facts.mjs'
import { KEY_RE } from './query.mjs'
import { storedHash } from './rows.mjs'

export const FEATURE_LANE = 'feature'
export const FEATURE_FETCH_FIELDS = 'summary,assignee,fixVersions,status,labels,created'
const SOURCE_LANES = new Set(['plan-scenario', 'run-finding', 'author-pr', 'explore-run'])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const labelsOf = (labels) => (Array.isArray(labels) ? labels.filter((l) => typeof l === 'string').sort() : [])

// Sorted, unique feature keys named by the plan-scenario, run-finding and author-pr rows.
export const featureKeysOfRows = (rows) =>
  [...new Set(rows.filter((r) => SOURCE_LANES.has(r?.lane)).flatMap(featuresOf))]
    .filter((key) => key !== NO_FEATURE && KEY_RE.test(key))
    .sort()

// What the collector hands readJira: keys from the fresh skill rows plus the stored ledger rows
// (a Jira-only collect still knows the plan, run and author lanes), and the stored feature rows.
export const featureInputs = (freshRows = [], storedRows = []) => ({
  keys: featureKeysOfRows([...freshRows, ...storedRows]),
  stored: storedRows.filter((r) => r?.lane === FEATURE_LANE),
})

const factsOf = (key, fields) => ({
  key,
  summary: summaryText(fields.summary),
  assignee: assigneeName(fields.assignee),
  fixVersions: versionNames(fields.fixVersions),
  status: fieldName(fields.status),
  labels: labelsOf(fields.labels),
  project: key.split('-')[0],
})

// key: the requested key (the one the lanes name); body: the GET issue response.
export const featureRow = (key, body, readAt) => {
  if (!isObject(body) || !isObject(body.fields)) return { ok: false, reason: 'MISSING_FIELDS' }
  const facts = factsOf(key, body.fields)
  const created = isInstant(body.fields.created) ? body.fields.created : null
  return {
    ok: true,
    row: {
      id: rowId(FEATURE_LANE, key), lane: FEATURE_LANE, date: (created ?? readAt).slice(0, 10), project: facts.project,
      view: null, job: null, model: null, facts,
      source: { kind: 'jira-feature', ref: `jira:${key}`, hash: storedHash({ ...facts, created }), readAt },
    },
  }
}

// Dry-run and notes counts: how many rows carry the display fields.
export const displayFieldCounts = (rows) => {
  const defects = rows.filter((r) => r.lane === 'defect')
  return {
    defectsWithSummary: defects.filter((r) => r.facts?.summary).length,
    defectsWithAssignee: defects.filter((r) => r.facts?.assignee).length,
    featureRows: rows.filter((r) => r.lane === FEATURE_LANE).length,
  }
}
