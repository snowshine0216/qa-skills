// delivery-feature rows (SPEC-feature-delivery §4, plan D3): one per feature × release. Pure.
// Display names only (summary, status, QA owner, assignee); never account ids.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { deliveryKind } from '../../delivery/sourceIds.mjs'
import { isIsoDate } from '../../ledger/schema.mjs'
import { assigneeName, fieldName, summaryText } from '../jira/facts.mjs'
import { KEY_RE } from '../jira/query.mjs'
import { storedHash } from '../jira/rows.mjs'
import { firstEntries } from './transitions.mjs'

export const DELIVERY_FEATURE_LANE = 'delivery-feature'

// Jira field ids, checked against the field list on 2026-11-24.
export const QA_OWNER_FIELD = 'customfield_10520'
export const RELEASE_VERSION_FIELD = 'customfield_10422' // single version; its .releaseDate is the release date
export const INTENT_FIELD = 'customfield_10041'
export const POPULATION_FIELDS = Object.freeze(['summary', 'status', 'issuetype', 'assignee', QA_OWNER_FIELD, RELEASE_VERSION_FIELD, INTENT_FIELD, 'created', 'project'])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const releaseDateOf = (fields) => {
  const date = fields[RELEASE_VERSION_FIELD]?.releaseDate
  return isIsoDate(date) ? date : null
}

const usable = (issue) => isObject(issue) && typeof issue.key === 'string' && KEY_RE.test(issue.key) && isObject(issue.fields)
const quarantined = (issue) => ({ ref: `jira:${typeof issue?.key === 'string' ? issue.key : 'unknown'}`, reason: 'BAD_KEY', detail: null })

// Features first, then ER stories; the first issue of a key wins.
export const populationItems = (features, stories) => {
  const tagged = [...features.map((issue) => ({ issue, kind: 'feature' })), ...stories.map((issue) => ({ issue, kind: 'er-story' }))]
  const good = tagged.filter((t) => usable(t.issue))
  const firstIndex = new Map(good.map((t, index) => [t.issue.key, index]).reverse())
  return {
    items: good.filter((t, index) => firstIndex.get(t.issue.key) === index),
    quarantine: tagged.filter((t) => !usable(t.issue)).map((t) => quarantined(t.issue)),
  }
}

// history: { transitions: [..] | null, reason: null | 'CHANGELOG_UNREADABLE' }.
export const featureFacts = ({ issue, kind, release, history, familyKeys, aiTested }) => ({
  key: issue.key,
  kind,
  release,
  releaseDate: releaseDateOf(issue.fields),
  summary: summaryText(issue.fields.summary),
  status: fieldName(issue.fields.status),
  qaOwner: assigneeName(issue.fields[QA_OWNER_FIELD]),
  assignee: assigneeName(issue.fields.assignee),
  transitions: history.transitions,
  transitionsReason: history.reason,
  ...firstEntries(history.transitions),
  familyKeys,
  aiTested,
})

export const featureRow = ({ readAt, ...input }) => {
  const facts = featureFacts(input)
  const created = isInstant(input.issue.fields.created) ? input.issue.fields.created : readAt
  return {
    id: rowId(DELIVERY_FEATURE_LANE, input.release, facts.key), lane: DELIVERY_FEATURE_LANE, date: created.slice(0, 10),
    project: facts.key.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: deliveryKind('jira', input.release), ref: `jira:${facts.key}`, hash: storedHash(facts), readAt },
  }
}
