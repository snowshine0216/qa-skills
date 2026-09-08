import { firstToDoneAt } from '../clock/firstToDone.mjs'
import { writeCustomerIndex } from '../customer/index.mjs'
import { parseIssueCustomers } from '../customer/parse.mjs'
import { writeIssuePreview } from '../customer/preview.mjs'
import { readRecord, writeRecord } from '../record/persist.mjs'
import { snapshotFromIssue } from '../record/snapshot.mjs'
import { statusCategoryKey } from './fields.mjs'
import { fetchChangelogs, fetchComments, searchPopulation } from './search.mjs'

async function loadExisting(outputRoot, issues) {
  const pairs = await Promise.all(
    issues.map(async (issue) => [issue.key, await readRecord(outputRoot, issue.key)]),
  )
  return new Map(pairs)
}

function clockFromIssue(issue, changelog) {
  return firstToDoneAt({
    statusCategory: statusCategoryKey(issue?.fields),
    changelog,
    resolutiondate: issue?.fields?.resolutiondate ?? null,
  })
}

function existingWithoutClock(existing) {
  if (!existing) return null
  return Object.fromEntries(
    Object.entries(existing).filter(([key]) => key !== 'firstToDoneAt'),
  )
}

export function recordFromIssue({ issue, existing, changelog, config }) {
  return snapshotFromIssue(issue, {
    config,
    existing: existingWithoutClock(existing),
    firstToDoneAt: clockFromIssue(issue, changelog),
  })
}

async function persistIssue({ outputRoot, issue, existing, changelog, config }) {
  const record = recordFromIssue({ issue, existing, changelog, config })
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

export function indexEntryFromIssue(issue, config) {
  const parsed = customersFromIssue(issue, config)
  return {
    key: issue.key,
    customers: parsed.customers,
    hasServiceNowCase: parsed.hasServiceNowCase,
  }
}

const fieldString = (value) => (typeof value === 'string' ? value : '')

export function previewEntryFromIssue(issue, config) {
  const fields = issue?.fields ?? {}
  return {
    key: issue.key,
    summary: fieldString(fields.summary),
    status: fieldString(fields.status?.name),
    customers: customersFromIssue(issue, config).customers,
  }
}

export async function acquireSources({ adapter, config, jiraConfig }) {
  const { issues, receipt } = await searchPopulation({ adapter, config, jiraConfig })
  const keys = issues.map((issue) => issue.key)
  const [comments, changelogs] = await Promise.all([
    fetchComments({ adapter, keys, jiraConfig }),
    fetchChangelogs({ adapter, keys, jiraConfig }),
  ])
  return { issues, searchReceipt: receipt, comments, changelogs }
}

export async function refresh({ outputRoot, adapter, config, jiraConfig = {} }) {
  const acquired = await acquireSources({ adapter, config, jiraConfig })
  const existingByKey = await loadExisting(outputRoot, acquired.issues)
  const records = []
  for (const issue of acquired.issues) {
    records.push(await persistIssue({
      outputRoot,
      issue,
      existing: existingByKey.get(issue.key) ?? null,
      changelog: acquired.changelogs.changelogs[issue.key],
      config,
    }))
  }
  const entries = acquired.issues.map((issue) => indexEntryFromIssue(issue, config))
  const previewEntries = acquired.issues.map((issue) => previewEntryFromIssue(issue, config))
  await writeCustomerIndex(outputRoot, entries)
  await writeIssuePreview(outputRoot, previewEntries)
  return {
    written: records.length,
    records,
    indexWritten: entries.length,
    receipts: [
      acquired.searchReceipt,
      ...acquired.comments.receipts,
      ...acquired.changelogs.receipts,
    ],
  }
}
