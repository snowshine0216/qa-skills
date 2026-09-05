import { firstToDoneAt } from '../clock/firstToDone.mjs'
import { writeCustomerIndex } from '../customer/index.mjs'
import { parseIssueCustomers } from '../customer/parse.mjs'
import { readRecord, writeRecord } from '../record/persist.mjs'
import { snapshotFromIssue } from '../record/snapshot.mjs'
import { statusCategoryKey } from './fields.mjs'
import { fetchChangelogs, searchPopulation } from './search.mjs'

const needsChangelog = (issue, existing) =>
  statusCategoryKey(issue?.fields) === 'done' && !existing?.firstToDoneAt

async function loadExisting(outputRoot, issues) {
  const pairs = await Promise.all(
    issues.map(async (issue) => [issue.key, await readRecord(outputRoot, issue.key)]),
  )
  return new Map(pairs)
}

async function persistIssue({ outputRoot, issue, existing, changelog, config }) {
  const record = snapshotFromIssue(issue, {
    config,
    existing,
    firstToDoneAt: existing?.firstToDoneAt ?? firstToDoneAt({
      statusCategory: statusCategoryKey(issue?.fields),
      changelog,
      resolutiondate: issue?.fields?.resolutiondate ?? null,
    }),
  })
  await writeRecord(outputRoot, record)
  return record
}

function indexEntryFromIssue(issue, config) {
  const fields = issue?.fields ?? {}
  const parsed = parseIssueCustomers({
    affectedCustomers: fields[config?.requiredFields?.affectedCustomers?.fieldId],
    serviceNowCase: fields[config?.indexFields?.serviceNowCase?.fieldId],
  })
  return {
    key: issue.key,
    customers: parsed.customers,
    hasServiceNowCase: parsed.hasServiceNowCase,
  }
}

export async function refresh({ outputRoot, adapter, config, jiraConfig = {} }) {
  const issues = await searchPopulation({ adapter, config, jiraConfig })
  const existingByKey = await loadExisting(outputRoot, issues)
  const changelogKeys = issues
    .filter((issue) => needsChangelog(issue, existingByKey.get(issue.key)))
    .map((issue) => issue.key)
  const changelogs = await fetchChangelogs({ adapter, keys: changelogKeys, jiraConfig })
  const records = []
  for (const issue of issues) {
    records.push(await persistIssue({
      outputRoot,
      issue,
      existing: existingByKey.get(issue.key) ?? null,
      changelog: changelogs[issue.key],
      config,
    }))
  }
  const entries = issues.map((issue) => indexEntryFromIssue(issue, config))
  await writeCustomerIndex(outputRoot, entries)
  return { written: records.length, records, indexWritten: entries.length }
}
