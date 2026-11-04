// Accepted source boundaries (spec R01/R02, AC70). Definitions are pure values.
import { newYorkLowerBound } from '../core/ny-time.mjs'

export const JIRA_SITE = 'strategyagile.atlassian.net'
export const SITE_SLUG = 'strategyagile'
export const PERSONAL_ACCOUNT = '5c6689ca27daf22edc5dc5be'
export const SECRET_NAMES = ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN']
export const RULE_VERSION = 'qa-progress-membership/v1'
const CUSTOMER_PROJECTS = ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN']
const CUSTOMER_FIELDS = ['created', 'updated', 'resolutiondate', 'resolution', 'project', 'issuetype', 'customfield_10355']
const FEATURE_FIELDS = ['summary', 'issuetype', 'customfield_10520', 'customfield_10422']

function customerDefinition() {
  return { sourceId: 'customer-rca', selection: {}, owner: 'customer-qa-owner', kind: 'customer',
    query: `project IN (${CUSTOMER_PROJECTS.join(', ')}) AND issuetype = Defect AND cf[10355] IS NOT EMPTY ORDER BY id ASC`,
    fields: CUSTOMER_FIELDS, parameterVersion: 'customer-rca-query/v1' }
}

function featureDefinition(release) {
  if (typeof release !== 'string' || !/^\d+\.\d+$/.test(release)) throw new Error('INVALID_RELEASE')
  return { sourceId: 'feature-obligations', selection: { release }, owner: 'feature-qa-owner', kind: 'feature',
    query: `issuetype = Feature AND cf[10520] = "${PERSONAL_ACCOUNT}" AND cf[10422] = "${release}" ORDER BY id ASC`,
    fields: FEATURE_FIELDS, parameterVersion: 'feature-obligations-query/v1' }
}

function automationPrDefinition() {
  return { sourceId: 'automation-prs', selection: {}, owner: 'automation-owner', kind: 'pull-request', transport: 'github',
    query: 'repo:mstr-kiai/web-dossier is:pr label:"Test Automation" author:xuyin_mstr',
    fields: ['title', 'state', 'draft', 'pull_request', 'labels', 'user', 'updated_at'], parameterVersion: 'automation-prs-query/v2' }
}

// T13-03 (spec (d), amendment R10): read-only searches for AI closes. Each query names its lower bound as New York
// wall time, so the query is bound per run (`queryFor`) from periodStart and, for the miss check, the cursor.
export const AI_CLOSE_LABEL = 'ai-fix-confirmation'
const AI_CLOSE_FIELDS = ['labels', 'resolution', 'resolutiondate', 'status']
const MISS_CHECK_LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000

function aiClosesDefinition() {
  return { sourceId: 'ai-closes', selection: {}, owner: 'rtt-owner', kind: 'ai-close', signal: 'label', query: null,
    queryFor: ({ periodStart }) => `labels = ${AI_CLOSE_LABEL} AND issuetype = Defect AND statusCategory = Done ` +
      `AND resolved >= "${newYorkLowerBound(periodStart)}" ORDER BY resolved ASC`,
    fields: AI_CLOSE_FIELDS, parameterVersion: 'ai-closes-query/v1' }
}

// The miss check asks from the start of its last successful run minus 2 days; its first run asks from periodStart.
const missCheckFrom = ({ periodStart, cursor }) =>
  (cursor ? new Date(Date.parse(cursor) - MISS_CHECK_LOOKBACK_MS).toISOString() : periodStart)

function aiCloseCandidatesDefinition() {
  return { sourceId: 'ai-close-candidates', selection: {}, owner: 'rtt-owner', kind: 'ai-close', signal: 'miss-scan', query: null,
    queryFor: bounds => `issuetype = Defect AND statusCategory = Done AND status CHANGED BY ${PERSONAL_ACCOUNT} ` +
      `AFTER "${newYorkLowerBound(missCheckFrom(bounds))}" AND (labels IS EMPTY OR labels != ${AI_CLOSE_LABEL}) ORDER BY resolved DESC`,
    fields: AI_CLOSE_FIELDS, parameterVersion: 'ai-close-candidates-query/v1' }
}

// T13-10 (addendum A1 §3, D21-D23, Def-2): read-only searches for owner AI labels over the whole window from the
// fixed tracking start (New York wall time), whatever periodStart the run gives (R13.7). `ai-escaped` is fetched
// here but stays out of the AI-involved union (D27).
export const AI_LABELS = ['ai-discovered', 'ai-filed', 'ai-assisted', 'ai-fix-confirmation', 'ai-escaped']
export const Q4_TRACKING_LABEL = 'xuyin_q4_2026'
const AI_LABEL_LIST = AI_LABELS.join(', ')
const AI_LABEL_FIELDS = ['labels', 'issuetype', 'created', 'project', 'reporter']
// Addendum §3: the label sources are small and read in pages of 100 (R13.6).
const AI_LABEL_PAGE_SIZE = 100
export const AI_LABEL_TRACKING_START = '2026-10-01T00:00:00+08:00'
const CREATED_FROM_TRACKING_START = `created >= "${newYorkLowerBound(AI_LABEL_TRACKING_START)}"`

function aiLabelsDefinition() {
  return { sourceId: 'ai-labels', selection: {}, owner: 'ai-label-owner', kind: 'ai-label', signal: 'label', 
    query: `labels in (${AI_LABEL_LIST}) AND ${CREATED_FROM_TRACKING_START} ORDER BY created ASC`,
    fields: AI_LABEL_FIELDS, pageSize: AI_LABEL_PAGE_SIZE, parameterVersion: 'ai-labels-query/v1' }
}

// The miss check: owner-reported Defects and Q4-tracked issues of any type that carry no AI label.
function aiLabelCandidatesDefinition() {
  return { sourceId: 'ai-label-candidates', selection: {}, owner: 'ai-label-owner', kind: 'ai-label', signal: 'miss-scan', 
    query: `((reporter = ${PERSONAL_ACCOUNT} AND issuetype = Defect) OR labels = ${Q4_TRACKING_LABEL}) ` +
      `AND ${CREATED_FROM_TRACKING_START} AND (labels IS EMPTY OR labels not in (${AI_LABEL_LIST})) ORDER BY created ASC`,
    fields: AI_LABEL_FIELDS, pageSize: AI_LABEL_PAGE_SIZE, parameterVersion: 'ai-label-candidates-query/v1' }
}

// A2-03 (#1117): RTT verification sources, read like `ai-closes` (search-only). During migration the pass source
// also reads `ai-fix-confirmation`; an issue found by more than one source counts once (lib/rtt/ai-verify.mjs).
export const AI_VERIFY_SOURCE_IDS = ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked']
const AI_VERIFY_LABELS = { 'ai-verify-pass': ['ai-verify-pass', 'ai-fix-confirmation'],
  'ai-verify-failed': ['ai-verify-failed'], 'ai-verify-blocked': ['ai-verify-blocked'] }
const labelClause = labels => (labels.length === 1 ? `labels = ${labels[0]}` : `labels in (${labels.join(', ')})`)

// M1: a Sync reads only issues updated since its start (`updatedSince` = New York wall time); null is the full read.
export const aiVerifyQuery = (sourceId, updatedSince = null) => `${labelClause(AI_VERIFY_LABELS[sourceId])}` +
  `${updatedSince == null ? '' : ` AND updated >= "${updatedSince}"`} ORDER BY created ASC`

function aiVerifyDefinition(sourceId) {
  return { sourceId, selection: {}, owner: 'rtt-owner', kind: 'ai-verify', signal: 'label',
    query: aiVerifyQuery(sourceId),
    fields: ['labels', 'issuetype', 'status', 'resolution', 'comment'], pageSize: AI_LABEL_PAGE_SIZE,
    parameterVersion: `${sourceId}-query/v1` }
}

// Addendum A2 feature-testing source: the local qa-plans tree, windowed from periodStart to the run's now.
function qaPlansDefinition() {
  return { sourceId: 'qa-plans', selection: {}, owner: 'feature-testing-owner', kind: 'qa-plans', transport: 'qa-plans',
    query: 'runs/*/test-results.md by Run: start in [periodStart, now)', fields: [], parameterVersion: 'qa-plans-runs/v1' }
}

// A definition whose query depends on the run gets it here; the others keep their fixed query.
export const withRunQuery = (definition, bounds) =>
  (definition.queryFor ? { ...definition, query: definition.queryFor(bounds) } : definition)

const DEFINERS = {
  'automation-prs': () => [automationPrDefinition()],
  'customer-rca': () => [customerDefinition()],
  'feature-obligations': source => {
    if (!Array.isArray(source.releases) || source.releases.length === 0) throw new Error('INVALID_RELEASE')
    return source.releases.map(featureDefinition)
  },
  'ai-closes': () => [aiClosesDefinition()],
  'ai-close-candidates': () => [aiCloseCandidatesDefinition()],
  'ai-labels': () => [aiLabelsDefinition()],
  'ai-label-candidates': () => [aiLabelCandidatesDefinition()],
  'qa-plans': () => [qaPlansDefinition()],
  ...Object.fromEntries(AI_VERIFY_SOURCE_IDS.map(sourceId => [sourceId, () => [aiVerifyDefinition(sourceId)]])),
}

export function definitionsFor(sources) {
  if (!Array.isArray(sources)) throw new Error('INVALID_SOURCES')
  return sources.flatMap(source => {
    const define = DEFINERS[source?.sourceId]
    if (!define) throw new Error('UNSUPPORTED_SOURCE')
    return define(source)
  })
}

const TRANSPORTS = { jira: { site: JIRA_SITE, secretNames: SECRET_NAMES }, github: { site: 'github.com', secretNames: ['GH_TOKEN'] },
  'qa-plans': { site: 'local-qa-plans', secretNames: [] } }

export const boundDefinition = (definition, principal) => ({ sourceId: definition.sourceId, owner: definition.owner,
  ...TRANSPORTS[definition.transport ?? 'jira'], principal, query: definition.query, fieldsRequested: definition.fields,
  parameterVersion: definition.parameterVersion, ruleVersion: RULE_VERSION, selection: definition.selection })
