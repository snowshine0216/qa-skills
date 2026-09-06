import { firstToDoneAt } from '../clock/firstToDone.mjs'
import { writeCustomerIndex } from '../customer/index.mjs'
import { parseIssueCustomers } from '../customer/parse.mjs'
import { writeIssuePreview } from '../customer/preview.mjs'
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

function customersFromIssue(issue, config) {
  const fields = issue?.fields ?? {}
  return parseIssueCustomers({
    affectedCustomers: fields[config?.requiredFields?.affectedCustomers?.fieldId],
    serviceNowCase: fields[config?.indexFields?.serviceNowCase?.fieldId],
  })
}

function indexEntryFromIssue(issue, config) {
  const parsed = customersFromIssue(issue, config)
  return {
    key: issue.key,
    customers: parsed.customers,
    hasServiceNowCase: parsed.hasServiceNowCase,
  }
}

const fieldString = (value) => (typeof value === 'string' ? value : '')

function previewEntryFromIssue(issue, config) {
  const fields = issue?.fields ?? {}
  return {
    key: issue.key,
    summary: fieldString(fields.summary),
    status: fieldString(fields.status?.name),
    customers: customersFromIssue(issue, config).customers,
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
  const previewEntries = issues.map((issue) => previewEntryFromIssue(issue, config))
  await writeCustomerIndex(outputRoot, entries)
  await writeIssuePreview(outputRoot, previewEntries)
  return { written: records.length, records, indexWritten: entries.length }
}
