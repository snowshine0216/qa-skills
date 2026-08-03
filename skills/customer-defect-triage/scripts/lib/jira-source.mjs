import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getJiraFields,
  searchJqlPages,
} from '../../../../lib/jira/client.mjs'

const quoteJql = (value) =>
  `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const projectClause = ({ projects }) =>
  `project IN (${projects.map(quoteJql).join(', ')})`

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
    return [logicalName, matches[0].id]
  }))

const jqlFieldName = (fieldSpec) =>
  typeof fieldSpec === 'string' ? fieldSpec : fieldSpec.jqlName

export const buildOpenScopeJql = (config) => [
  `issuetype = ${quoteJql(config.issueType)}`,
  'statusCategory != Done',
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  `(${quoteJql(jqlFieldName(config.requiredFields.release))} = ${quoteJql(config.unscheduledRelease)} OR ` +
    `${quoteJql(jqlFieldName(config.requiredFields.release))} IS EMPTY)`,
  'ORDER BY updated ASC, key ASC',
].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')

export const buildChangedScopeJql = (config, since) => [
  `issuetype = ${quoteJql(config.issueType)}`,
  `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
  projectClause(config),
  `updated >= ${quoteJql(formatJiraMinute(since))}`,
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

export async function fetchCompleteIssues(jiraConfig, sourceConfig, options, overrides = {}) {
  const deps = {
    getJiraFields, searchJqlPages, getIssue, getAllIssueComments, getAllIssueChangelog,
    ...overrides,
  }
  const jiraFields = await deps.getJiraFields(jiraConfig)
  const fieldIds = resolveRequiredFields(jiraFields, sourceConfig.requiredFields)
  const searchRequest = (jql) => ({ jql, fields: ['key'], maxResults: 100 })
  const open = await deps.searchJqlPages(
    jiraConfig,
    searchRequest(buildOpenScopeJql(sourceConfig))
  )
  const changed = await deps.searchJqlPages(
    jiraConfig,
    searchRequest(buildChangedScopeJql(sourceConfig, options.since))
  )
  const keys = distinctKeys(open.issues, changed.issues, options.trackedOpenKeys ?? [])
  const issues = await Promise.all(keys.map((key) => hydrateIssue(jiraConfig, key, deps)))

  return {
    fieldIds,
    issues: [...issues].sort(byRevisionAndKey),
    queryEvidence: {
      openPages: open.pageCount,
      changedPages: changed.pageCount,
      distinctKeys: keys.length,
    },
  }
}
