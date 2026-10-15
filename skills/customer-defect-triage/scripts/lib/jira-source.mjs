import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getJiraFields,
  searchJqlPages,
} from '../../../../lib/jira/client.mjs'
import { resolveJiraAccountZone } from './jiraSource/accountZone.mjs'
import { declareAsOf } from './jiraSource/asOf.mjs'
import { hydrateKeys } from './jiraSource/hydrate.mjs'
import { hasLiveSourceScope, requireAllowedSourceScope } from './source-scope.mjs'

export { JIRA_HYDRATE_CONCURRENCY } from './jiraSource/constants.mjs'

export const quoteJql = (value) =>
  `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const projectValue = (project) => /^[A-Z][A-Z0-9]+$/.test(project) ? project : quoteJql(project)

export const projectClause = ({ projects }) =>
  `project IN (${requireAllowedSourceScope(projects).map(projectValue).join(', ')})`

const jiraZone = (timeZone) => {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') {
    throw new Error(`Invalid Jira timezone: ${timeZone}`)
  }
  try {
    Intl.DateTimeFormat('en-CA', { timeZone })
  } catch {
    throw new Error(`Invalid Jira timezone: ${timeZone}`)
  }
  return timeZone
}

const jiraMinuteText = (instant, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant)
  const value = (type) => parts.find((part) => part.type === type)?.value
  const hour = value('hour') === '24' ? '00' : value('hour')
  return `${value('year')}-${value('month')}-${value('day')} ${hour}:${value('minute')}`
}

export const formatJiraMinute = (instant, timeZone) => {
  const zone = jiraZone(timeZone)
  const date = new Date(instant)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid changed-since timestamp: ${instant}`)
  return jiraMinuteText(date, zone)
}

export const resolveRequiredFields = (jiraFields, requiredNames) =>
  Object.fromEntries(Object.entries(requiredNames).map(([logicalName, fieldSpec]) => {
    const jiraName = typeof fieldSpec === 'string' ? fieldSpec : fieldSpec.catalogName
    const matches = jiraFields.filter(({ name }) => name === jiraName)
    if (matches.length === 0) throw new Error(`Required Jira field "${jiraName}" was not found`)
    if (matches.length > 1) throw new Error(`Required Jira field "${jiraName}" is ambiguous`)
    if (fieldSpec.fieldId && matches[0].id !== fieldSpec.fieldId) {
      throw new Error(`Required Jira field "${jiraName}" must use stable ID "${fieldSpec.fieldId}"`)
    }
    return [logicalName, matches[0].id]
  }))

export const jqlFieldName = (fieldSpec) =>
  typeof fieldSpec === 'string' ? fieldSpec : fieldSpec.jqlName

const escalationJqlName = (config) => {
  const escalation = config.requiredFields?.executiveEscalation
  const name = typeof escalation === 'string' ? escalation : jqlFieldName(escalation ?? {})
  if (typeof name !== 'string' || !name.trim()) {
    throw new Error('Required Jira field "executiveEscalation" must be configured')
  }
  return quoteJql(name)
}

const issueTypeClause = (config) => {
  const defect = `issuetype = ${quoteJql(config.issueType)}`
  if (config.includeEscalatedAndStories !== true) return defect
  return `(${defect} OR (issuetype = "Story" AND ${escalationJqlName(config)} = "Yes"))`
}

const revisedScopeClause = (config) => {
  const escalation = config.requiredFields?.executiveEscalation
  if (typeof escalation === 'string' ? !escalation.trim() : !escalation) {
    throw new Error('Required Jira field "executiveEscalation" must be configured')
  }
  const escalationJqlName = jqlFieldName(escalation)
  if (typeof escalationJqlName !== 'string' || !escalationJqlName.trim()) {
    throw new Error('Required Jira field "executiveEscalation" must be configured')
  }
  const release = quoteJql(jqlFieldName(config.requiredFields.release))
  const unscheduled = quoteJql(config.unscheduledRelease)
  const releaseMatch = hasLiveSourceScope(config.projects)
    ? `${release} IN (${unscheduled}, ${quoteJql('Urgent Research')})`
    : `${release} = ${unscheduled}`
  return `(${quoteJql(escalationJqlName)} = "Yes" OR ${releaseMatch} OR ${release} IS EMPTY)`
}

export const buildOpenScopeJql = (config) => [
  issueTypeClause(config),
  'statusCategory != Done',
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  revisedScopeClause(config),
  'ORDER BY updated ASC, key ASC',
].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')

export const buildChangedScopeJql = (config, since, timeZone) => [
  issueTypeClause(config),
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  `updated >= ${quoteJql(formatJiraMinute(since, timeZone))}`,
  'ORDER BY updated ASC, key ASC',
].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')

const staleDays = (days) => Number.isFinite(days) && days > 0 ? Math.trunc(days) : 14

export const buildStaleScopeJql = (config, { days = 14 } = {}) => [
  `issuetype = ${quoteJql(config.issueType)}`,
  'statusCategory != Done',
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  `updated <= -${staleDays(days)}d`,
  'ORDER BY updated ASC, key ASC',
].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')

export const distinctKeys = (...groups) => [
  ...new Set(groups.flat().map((item) => typeof item === 'string' ? item : item?.key).filter(Boolean)),
]

export const searchRequest = (jql) => ({ jql, fields: ['key'], maxResults: 100 })

export const sourceReads = (overrides) => ({
  getJiraFields, searchJqlPages, getIssue, getAllIssueComments, getAllIssueChangelog,
  ...overrides,
})

export async function fetchCompleteIssues(jiraConfig, sourceConfig, options, overrides = {}) {
  const asOf = declareAsOf({ asOf: options.asOf, now: overrides.now })
  const zoned = await resolveJiraAccountZone({ jiraConfig, request: overrides.request })
  const deps = sourceReads(overrides)
  const jiraFields = await deps.getJiraFields(jiraConfig)
  const fieldIds = resolveRequiredFields(jiraFields, sourceConfig.requiredFields)
  const open = await deps.searchJqlPages(jiraConfig, searchRequest(buildOpenScopeJql(sourceConfig)))
  const changed = await deps.searchJqlPages(
    jiraConfig,
    searchRequest(buildChangedScopeJql(sourceConfig, options.since, zoned.timeZone)),
  )
  const extra = options.extraJql
    ? await deps.searchJqlPages(jiraConfig, searchRequest(options.extraJql))
    : { issues: [] }
  const keys = distinctKeys(
    open.issues, changed.issues, extra.issues,
    options.trackedOpenKeys ?? [], options.additionalKeys ?? [],
  )
  return {
    fieldIds,
    issues: await hydrateKeys(jiraConfig, keys, deps, { asOf }),
    queryEvidence: {
      openPages: open.pageCount,
      changedPages: changed.pageCount,
      distinctKeys: keys.length,
      asOf,
    },
  }
}

export async function fetchStaleIssues(jiraConfig, sourceConfig, options = {}, overrides = {}) {
  const asOf = declareAsOf({ asOf: options.asOf, now: overrides.now })
  const deps = sourceReads(overrides)
  const jiraFields = await deps.getJiraFields(jiraConfig)
  const fieldIds = resolveRequiredFields(jiraFields, sourceConfig.requiredFields)
  const stale = await deps.searchJqlPages(
    jiraConfig,
    searchRequest(buildStaleScopeJql(sourceConfig, { days: options.days ?? 14 })),
  )
  const keys = distinctKeys(stale.issues, options.additionalKeys ?? [])
  return {
    fieldIds,
    issues: await hydrateKeys(jiraConfig, keys, deps, { asOf }),
    queryEvidence: { stalePages: stale.pageCount, distinctKeys: keys.length, asOf },
  }
}
