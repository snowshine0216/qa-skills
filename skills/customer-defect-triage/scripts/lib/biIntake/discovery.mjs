import { sourceReads, resolveRequiredFields, distinctKeys, searchRequest, quoteJql } from '../jira-source.mjs'
import { hydrateKeys } from '../jiraSource/hydrate.mjs'

export function biOpenJql(policy, sourceConfig) {
  const types = policy.issueTypes.map(quoteJql).join(', ')
  const customer = quoteJql(sourceConfig.requiredFields.affectedCustomers.jqlName)
  return `project = BI AND issuetype IN (${types}) AND statusCategory != Done AND ${customer} IS NOT EMPTY ORDER BY updated ASC, key ASC`
}

export async function discoverBi({ jiraConfig, sourceConfig, policy, cursor, trackedKeys, now, reads }) {
  const deps = sourceReads(reads)
  const catalog = await deps.getJiraFields(jiraConfig)
  resolveRequiredFields(catalog, sourceConfig.requiredFields)
  const open = cursor?.watermark ? { issues: [], pageCount: 0 }
    : await deps.searchJqlPages(jiraConfig, searchRequest(biOpenJql(policy, sourceConfig)))
  const changed = cursor?.watermark
    ? await deps.searchJqlPages(jiraConfig, searchRequest(
      `project = BI AND updated >= ${quoteJql(cursor.watermark.slice(0, 16).replace('T', ' '))} ORDER BY updated ASC, key ASC`,
    ))
    : { issues: [], pageCount: 0 }
  const keys = distinctKeys(open.issues, changed.issues, trackedKeys ?? [])
  const issues = await hydrateKeys(jiraConfig, keys, deps, { asOf: now })
  const ownershipFields = catalog.filter((field) => policy.ownershipFieldNames.includes(field.name))
  return {
    issues, ownershipFields,
    queryEvidence: { openPages: open.pageCount, changedPages: changed.pageCount, keys, asOf: now },
  }
}
