import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getJiraFields,
  searchJqlPages,
} from '../../../../lib/jira/client.mjs'
import { requireAllowedSourceScope } from './source-scope.mjs'

const quoteJql = (value) =>
  `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const projectValue = (project) => /^[A-Z][A-Z0-9]+$/.test(project) ? project : quoteJql(project)

const projectClause = ({ projects }) =>
  `project IN (${requireAllowedSourceScope(projects).map(projectValue).join(', ')})`

const formatJiraMinute = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid changed-since timestamp: ${value}`)
  return date.toISOString().slice(0, 16).replace('T', ' ')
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

const jqlFieldName = (fieldSpec) =>
  typeof fieldSpec === 'string' ? fieldSpec : fieldSpec.jqlName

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
  return `(${quoteJql(escalationJqlName)} = "Yes" OR ${release} = ` +
    `${quoteJql(config.unscheduledRelease)} OR ${release} IS EMPTY)`
}

export const buildOpenScopeJql = (config) => [
  `issuetype = ${quoteJql(config.issueType)}`,
  'statusCategory != Done',
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  revisedScopeClause(config),
  'ORDER BY updated ASC, key ASC',
].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')

export const buildChangedScopeJql = (config, since) => [
  `issuetype = ${quoteJql(config.issueType)}`,
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  `updated >= ${quoteJql(formatJiraMinute(since))}`,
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

const distinctKeys = (...groups) => [
  ...new Set(groups.flat().map((item) => typeof item === 'string' ? item : item?.key).filter(Boolean)),
]

const hydrateIssue = async (jiraConfig, issueKey, deps) => {
  const issue = await deps.getIssue(jiraConfig, issueKey)
  const [comments, changelog] = await Promise.all([
    deps.getAllIssueComments(jiraConfig, issueKey),
    deps.getAllIssueChangelog(jiraConfig, issueKey),
  ])
  return { issue, comments, changelog }
}

const byRevisionAndKey = (left, right) => {
  const leftRevision = left.issue?.fields?.updated ?? ''
  const rightRevision = right.issue?.fields?.updated ?? ''
  return leftRevision.localeCompare(rightRevision) || left.issue.key.localeCompare(right.issue.key)
}

const searchRequest = (jql) => ({ jql, fields: ['key'], maxResults: 100 })

const hydrateKeys = async (jiraConfig, keys, deps) => {
  const issues = await Promise.all(keys.map((key) => hydrateIssue(jiraConfig, key, deps)))
  return [...issues].sort(byRevisionAndKey)
}

const sourceReads = (overrides) => ({
  getJiraFields, searchJqlPages, getIssue, getAllIssueComments, getAllIssueChangelog,
  ...overrides,
})

export async function fetchCompleteIssues(jiraConfig, sourceConfig, options, overrides = {}) {
  const deps = sourceReads(overrides)
  const jiraFields = await deps.getJiraFields(jiraConfig)
  const fieldIds = resolveRequiredFields(jiraFields, sourceConfig.requiredFields)
  const open = await deps.searchJqlPages(jiraConfig, searchRequest(buildOpenScopeJql(sourceConfig)))
  const changed = await deps.searchJqlPages(
    jiraConfig,
    searchRequest(buildChangedScopeJql(sourceConfig, options.since)),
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
    issues: await hydrateKeys(jiraConfig, keys, deps),
    queryEvidence: {
      openPages: open.pageCount,
      changedPages: changed.pageCount,
      distinctKeys: keys.length,
    },
  }
}

export async function fetchStaleIssues(jiraConfig, sourceConfig, options = {}, overrides = {}) {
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
    issues: await hydrateKeys(jiraConfig, keys, deps),
    queryEvidence: { stalePages: stale.pageCount, distinctKeys: keys.length },
  }
}
