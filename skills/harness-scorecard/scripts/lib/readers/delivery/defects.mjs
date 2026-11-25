// delivery-defect rows (SPEC-feature-delivery §2 defect join, §4 lane): one per defect × feature × release.
// Pure. A defect joins a feature when its parent is a family member ('parent') or when it is linked to
// the feature or a family member ('link'); parent wins for one feature. A defect joining two features
// gives one row per feature. Display names only; Affected Customers is stored as a boolean.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { deliveryKind } from '../../delivery/sourceIds.mjs'
import { assigneeName, fieldName, summaryText } from '../jira/facts.mjs'
import { chunk, KEY_RE } from '../jira/query.mjs'
import { storedHash } from '../jira/rows.mjs'
import { CHILD_CHUNK } from './family.mjs'

export const DELIVERY_DEFECT_LANE = 'delivery-defect'
// Jira field ids, checked against the field list on 2026-11-24.
export const REGRESSION_FIELD = 'customfield_10040'
export const AFFECTED_CUSTOMERS_FIELD = 'customfield_10355'
export const DEFECT_FIELDS = Object.freeze(['status', 'resolution', 'resolutiondate', 'created', 'labels', 'parent', 'issuelinks', REGRESSION_FIELD, AFFECTED_CUSTOMERS_FIELD, 'summary', 'assignee', 'project'])

const KEPT_LABELS = new Set(['defect-fix-by-mstr-agent-coding', 'ai-escaped', 'ai-discovered', 'ai-filed'])
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const uniqueKeys = (keys) => [...new Set(keys.filter((key) => typeof key === 'string' && KEY_RE.test(key)))].sort(byKey)
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export const defectParentJqls = (familyKeys) =>
  chunk(uniqueKeys(familyKeys), CHILD_CHUNK).map((part) => `issuetype = Defect AND parent in (${part.join(', ')}) ORDER BY key ASC`)

// linkedIssues() takes one key, so one search per feature.
export const defectLinkJqls = (featureKeys) =>
  uniqueKeys(featureKeys).map((key) => `issuetype = Defect AND issue in linkedIssues(${key}) ORDER BY key ASC`)

export const linkKeys = (fields) => (Array.isArray(fields?.issuelinks) ? fields.issuelinks : []).map((l) => (l?.inwardIssue ?? l?.outwardIssue)?.key)

const joinOf = (parent, links) => ({ key, familyKeys }) => {
  const family = new Set([key, ...(familyKeys ?? [])])
  if (family.has(parent)) return { featureKey: key, joinedBy: 'parent' }
  return links.some((k) => family.has(k)) ? { featureKey: key, joinedBy: 'link' } : null
}

// features: [{ key, familyKeys }] → [{ featureKey, joinedBy }] in feature order.
export const joinsOf = (issue, features) =>
  features.map(joinOf(issue?.fields?.parent?.key, linkKeys(issue?.fields))).filter(Boolean)

const optionValue = (raw) => {
  const option = Array.isArray(raw) ? raw.find((o) => o !== null && o !== undefined) : raw
  return isObject(option) && typeof option.value === 'string' ? option.value : null
}
const isSet = (value) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)
const keptLabels = (labels) => (Array.isArray(labels) ? labels : [])
  .filter((l) => typeof l === 'string' && (l.startsWith('auto-fix-') || KEPT_LABELS.has(l))).sort()

export const defectFacts = ({ issue, featureKey, joinedBy, release }) => {
  const { fields } = issue
  return {
    key: issue.key, featureKey, release, created: fields.created,
    resolutiondate: isInstant(fields.resolutiondate) ? fields.resolutiondate : null,
    resolution: fieldName(fields.resolution), status: fieldName(fields.status),
    regression: optionValue(fields[REGRESSION_FIELD]), labels: keptLabels(fields.labels),
    affectedCustomers: isSet(fields[AFFECTED_CUSTOMERS_FIELD]), joinedBy,
    summary: summaryText(fields.summary), assignee: assigneeName(fields.assignee),
  }
}

const defectRow = ({ readAt, ...input }) => {
  const facts = defectFacts(input)
  return {
    id: rowId(DELIVERY_DEFECT_LANE, input.release, facts.featureKey, facts.key), lane: DELIVERY_DEFECT_LANE,
    date: facts.created.slice(0, 10), project: facts.key.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: deliveryKind('jira', input.release), ref: `jira:${facts.key}`, hash: storedHash(facts), readAt },
  }
}

export const problem = (issue) => {
  if (!isObject(issue) || typeof issue.key !== 'string' || !KEY_RE.test(issue.key)) return 'BAD_KEY'
  return isObject(issue.fields) && isInstant(issue.fields.created) ? null : 'BAD_CREATED'
}
export const quarantined = (issue, reason) => ({ ref: `jira:${typeof issue?.key === 'string' ? issue.key : 'unknown'}`, reason, detail: null })

// The first issue of a key wins (the same defect comes from several searches).
export const firstOfKey = (issues) => {
  const firstIndex = new Map(issues.map((issue, index) => [issue.key, index]).reverse())
  return issues.filter((issue, index) => firstIndex.get(issue.key) === index)
}

const byFeatureThenKey = (a, b) => byKey(a.facts.featureKey, b.facts.featureKey) || byKey(a.facts.key, b.facts.key)

// issues: merged defect searches; features: [{ key, familyKeys }] → { rows, quarantine }.
export const defectRows = ({ issues, features, release, readAt }) => {
  const bad = issues.map((issue) => ({ issue, reason: problem(issue) })).filter((p) => p.reason)
  const good = firstOfKey(issues.filter((issue) => !problem(issue)))
  const rows = good.flatMap((issue) => joinsOf(issue, features).map((join) => defectRow({ issue, ...join, release, readAt })))
  return { rows: rows.sort(byFeatureThenKey), quarantine: bad.map((p) => quarantined(p.issue, p.reason)) }
}
