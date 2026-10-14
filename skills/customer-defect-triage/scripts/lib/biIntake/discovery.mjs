import { sourceReads, resolveRequiredFields, distinctKeys, searchRequest, quoteJql, formatJiraMinute } from '../jira-source.mjs'
import { hydrateKeys } from '../jiraSource/hydrate.mjs'
import { assertTransportBudget, TRANSPORT_FAILED } from './issueFailures.mjs'

const ACCOUNT_ZONE_BOUND = 'jira-account-zone'
const emptySearch = () => ({ issues: [], pageCount: 0 })

export function biOpenJql(policy, sourceConfig) {
  const types = policy.issueTypes.map(quoteJql).join(', ')
  const customer = quoteJql(sourceConfig.requiredFields.affectedCustomers.jqlName)
  return `project = BI AND issuetype IN (${types}) AND statusCategory != Done AND ${customer} IS NOT EMPTY ORDER BY updated ASC, key ASC`
}

const needsOpenCensus = (cursor) => !cursor?.watermark || cursor.bound !== ACCOUNT_ZONE_BOUND

const changedJql = (watermark, timeZone) =>
  `project = BI AND updated >= ${quoteJql(formatJiraMinute(watermark, timeZone))} ORDER BY updated ASC, key ASC`

export async function discoverBi({ jiraConfig, sourceConfig, policy, cursor, trackedKeys, now, reads }) {
  const deps = sourceReads(reads)
  const catalog = await deps.getJiraFields(jiraConfig)
  resolveRequiredFields(catalog, sourceConfig.requiredFields)
  const open = needsOpenCensus(cursor)
    ? await deps.searchJqlPages(jiraConfig, searchRequest(biOpenJql(policy, sourceConfig)))
    : emptySearch()
  const changed = cursor?.watermark
    ? await deps.searchJqlPages(jiraConfig, searchRequest(changedJql(cursor.watermark, jiraConfig.timeZone)))
    : emptySearch()
  const keys = distinctKeys(open.issues, changed.issues, trackedKeys ?? [])
  const transportFailures = []
  const issues = await hydrateKeys(jiraConfig, keys, deps, { asOf: now, omitAbsent: true,
    onIsolatedFailure: (issueKey, error) => transportFailures.push({ issueKey, code: TRANSPORT_FAILED,
      status: error.status ?? null, message: String(error?.message ?? error) }) })
  assertTransportBudget(transportFailures, keys.length)
  const ownershipFields = catalog.filter((field) => policy.ownershipFieldNames.includes(field.name))
  return {
    issues, ownershipFields, transportFailures,
    queryEvidence: { openPages: open.pageCount, changedPages: changed.pageCount, keys, asOf: now },
  }
}
