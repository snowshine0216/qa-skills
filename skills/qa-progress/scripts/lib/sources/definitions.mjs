// Accepted source boundaries (spec R01/R02, AC70). Definitions are pure values.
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

function rttDefinition() {
  return { sourceId: 'rtt-eligible', selection: {}, owner: 'rtt-owner', kind: 'rtt', transport: 'rtt',
    query: 'supplied:daily-rtt-eligible/v0-unqualified', fields: ['disposition', 'workIds'],
    parameterVersion: 'rtt-eligible/v0-unqualified' }
}

const DEFINERS = {
  'automation-prs': () => [automationPrDefinition()],
  'customer-rca': () => [customerDefinition()],
  'feature-obligations': source => {
    if (!Array.isArray(source.releases) || source.releases.length === 0) throw new Error('INVALID_RELEASE')
    return source.releases.map(featureDefinition)
  },
  'rtt-eligible': () => [rttDefinition()],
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
  rtt: { site: 'supplied-rtt', secretNames: [] } }

export const boundDefinition = (definition, principal) => ({ sourceId: definition.sourceId, owner: definition.owner,
  ...TRANSPORTS[definition.transport ?? 'jira'], principal, query: definition.query, fieldsRequested: definition.fields,
  parameterVersion: definition.parameterVersion, ruleVersion: RULE_VERSION, selection: definition.selection })
