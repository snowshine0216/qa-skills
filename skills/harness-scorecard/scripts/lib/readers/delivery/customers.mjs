// delivery-customer rows (SPEC-feature-delivery §5 customer.by-feature, T6). Pure. One customer search per
// release: Defects with Affected Customers set or labelled ai-escaped, created on or after the day of the
// release's earliest first In Progress and never before the customer cutoff (M2, delivery/customerCutoff.mjs), in the projects of its features (chunks of 50, keys validated
// before they reach JQL). A row per defect × release; its facts are the delivery-defect facts without
// featureKey / joinedBy (no join here: attribution decides), plus the parent key and the linked keys.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { sinceDay } from '../../delivery/customerCutoff.mjs'
import { deliveryKind } from '../../delivery/sourceIds.mjs'
import { chunk, KEY_RE } from '../jira/query.mjs'
import { storedHash } from '../jira/rows.mjs'
import { defectFacts, firstOfKey, linkKeys, problem, quarantined } from './defects.mjs'
import { CHILD_CHUNK } from './family.mjs'

export const DELIVERY_CUSTOMER_LANE = 'delivery-customer'
const PROJECT_RE = /^[A-Z][A-Z0-9_]+$/
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

const projectsOf = (features) => [...new Set(features.map((f) => f.key).filter((k) => KEY_RE.test(k ?? '')).map((k) => k.split('-')[0]))]
  .filter((p) => PROJECT_RE.test(p)).sort()

const earliestDay = (features) => {
  const starts = features.map((f) => f.firstInProgress).filter(isInstant).map((at) => new Date(at).toISOString()).sort()
  return starts.length ? starts[0].slice(0, 10) : null
}

const jqlOf = (since) => (projects) =>
  `issuetype = Defect AND ("Affected Customers" is not EMPTY OR labels = ai-escaped) AND created >= "${since}" AND project in (${projects.join(', ')}) ORDER BY key ASC`

// features: the release's delivery-feature facts → { since, projects, jqls, reason? }.
export const customerJqls = (features) => {
  const projects = projectsOf(features)
  const since = sinceDay(earliestDay(features))
  if (!since) return { since, projects, jqls: [], reason: 'NO_FEATURE_IN_PROGRESS' }
  return { since, projects, jqls: chunk(projects, CHILD_CHUNK).map(jqlOf(since)) }
}

const customerFacts = (issue, release) => {
  const { featureKey: _featureKey, joinedBy: _joinedBy, ...facts } = defectFacts({ issue, featureKey: null, joinedBy: null, release })
  const parent = issue.fields.parent?.key
  return { ...facts, parent: KEY_RE.test(parent ?? '') ? parent : null, linkKeys: [...new Set(linkKeys(issue.fields).filter((k) => KEY_RE.test(k ?? '')))].sort(byKey) }
}

const customerRow = ({ issue, release, readAt }) => {
  const facts = customerFacts(issue, release)
  return {
    id: rowId(DELIVERY_CUSTOMER_LANE, release, facts.key), lane: DELIVERY_CUSTOMER_LANE, date: facts.created.slice(0, 10),
    project: facts.key.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: deliveryKind('jira', release), ref: `jira:${facts.key}`, hash: storedHash(facts), readAt },
  }
}

// issues: the merged customer searches → { rows (by key), quarantine }.
export const customerRows = ({ issues, release, readAt }) => {
  const bad = issues.filter((issue) => problem(issue))
  const good = firstOfKey(issues.filter((issue) => !problem(issue)))
  return {
    rows: good.map((issue) => customerRow({ issue, release, readAt })).sort((a, b) => byKey(a.facts.key, b.facts.key)),
    quarantine: bad.map((issue) => quarantined(issue, problem(issue))),
  }
}
