import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getJiraConfig } from '../../../../lib/env.mjs'
import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getJiraFields,
} from '../../../../lib/jira/client.mjs'
import { resolveRequiredFields } from './jira-source.mjs'
import { normalizeSourceRecord } from './source-record.mjs'
import { writeSourceRecord } from './source-store.mjs'

const COMPARED_FIELDS = Object.freeze([
  'commentCount',
  'changelogCount',
  'assigneeAccountId',
  'assigneeDisplayName',
  'updated',
  'sourceRevision',
])

export const describeRawSource = ({ issue, comments, changelog }) => ({
  issueKey: issue.key,
  commentCount: comments.length,
  changelogCount: changelog.length,
  assigneeAccountId: issue.fields.assignee?.accountId ?? null,
  assigneeDisplayName: issue.fields.assignee?.displayName ?? null,
  updated: issue.fields.updated,
  sourceRevision: issue.fields.updated,
})

export const describePersistedRecord = (record) => ({
  issueKey: record.issueKey,
  commentCount: record.comments.length,
  changelogCount: record.changelog.length,
  assigneeAccountId: record.fields.assignee?.accountId ?? null,
  assigneeDisplayName: record.fields.assignee?.displayName ?? null,
  updated: record.fields.updated,
  sourceRevision: record.sourceRevision,
})

const differencesFor = (expected, actual) =>
  COMPARED_FIELDS.filter((field) => expected[field] !== actual[field]).map((field) => ({
    issueKey: expected.issueKey,
    field,
    expected: expected[field],
    actual: actual[field],
  }))

export const compareSourceSets = (expected, actual) => {
  const expectedByKey = new Map(expected.map((item) => [item.issueKey, item]))
  const actualByKey = new Map(actual.map((item) => [item.issueKey, item]))
  const missingKeys = [...expectedByKey.keys()].filter((key) => !actualByKey.has(key)).sort()
  const extraKeys = [...actualByKey.keys()].filter((key) => !expectedByKey.has(key)).sort()
  const sharedKeys = [...expectedByKey.keys()].filter((key) => actualByKey.has(key)).sort()
  const mismatches = sharedKeys.flatMap((key) =>
    differencesFor(expectedByKey.get(key), actualByKey.get(key)))
  return {
    missingKeys,
    extraKeys,
    mismatches,
    mismatchCount: missingKeys.length + extraKeys.length + mismatches.length,
  }
}

const row = (record) =>
  `| ${record.issueKey} | ${record.assigneeDisplayName ?? 'Unassigned'} | ` +
  `${record.assigneeAccountId ?? 'Unassigned'} | ` +
  `${record.commentCount} | ${record.changelogCount} | ${record.updated} |`

export const renderReconciliationMarkdown = (report) => [
  '# Stage 1 Jira Reconciliation',
  '',
  `Generated: ${report.generatedAt}`,
  '',
  `- Issue count: ${report.issueCount}`,
  `- Mismatch count: ${report.mismatchCount}`,
  `- Missing keys: ${report.missingKeys.join(', ') || 'None'}`,
  `- Extra keys: ${report.extraKeys.join(', ') || 'None'}`,
  '',
  '| Issue | Assignee | Assignee account ID | Comments | Changelog | Updated |',
  '|---|---|---|---:|---:|---|',
  ...report.records.map(row),
  '',
  '## Mismatches',
  '',
  ...(report.mismatches.length === 0
    ? ['None.']
    : report.mismatches.map((item) =>
      `- ${item.issueKey} ${item.field}: expected ${item.expected}, actual ${item.actual}`)),
  '',
  'This artifact contains reconciliation metadata only; Jira body text is excluded.',
  '',
].join('\n')

const hydrate = async (config, issueKey, deps) => {
  const issue = await deps.getIssue(config, issueKey)
  const [comments, changelog] = await Promise.all([
    deps.getAllIssueComments(config, issueKey),
    deps.getAllIssueChangelog(config, issueKey),
  ])
  return { issue, comments, changelog }
}

const writeAtomic = async (path, content, deps) => {
  const temporaryPath = `${path}.${deps.nonce()}.tmp`
  await deps.writeFile(temporaryPath, content, 'utf8')
  await deps.rename(temporaryPath, path)
}

const defaultSourceConfig = async () =>
  JSON.parse(await readFile(new URL('../../config/jira-source.json', import.meta.url), 'utf8'))

export async function runLiveReconciliation(options, overrides = {}) {
  const deps = {
    getJiraConfig, getJiraFields, getIssue, getAllIssueComments, getAllIssueChangelog,
    writeSourceRecord, readFile, mkdir, rename, writeFile, nonce: randomUUID,
    sourceConfig: defaultSourceConfig,
    now: () => new Date().toISOString(),
    ...overrides,
  }
  const config = deps.getJiraConfig()
  const sourceConfig = await deps.sourceConfig()
  const fields = await deps.getJiraFields(config)
  const fieldIds = resolveRequiredFields(fields, sourceConfig.requiredFields)
  const rawSources = await Promise.all(options.keys.map((key) => hydrate(config, key, deps)))
  const sourceDir = join(options.outputDir, 'source-records')
  const stored = await Promise.all(rawSources.map((source) =>
    deps.writeSourceRecord(sourceDir, normalizeSourceRecord({ ...source, fieldIds }))))
  const persisted = await Promise.all(stored.map(async ({ path }) =>
    JSON.parse(await deps.readFile(path, 'utf8'))))
  const expected = rawSources.map(describeRawSource)
  const records = persisted.map(describePersistedRecord).sort((a, b) =>
    a.issueKey.localeCompare(b.issueKey))
  const comparison = compareSourceSets(expected, records)
  const report = {
    schemaVersion: 1,
    generatedAt: deps.now(),
    issueCount: records.length,
    ...comparison,
    records,
  }

  await deps.mkdir(options.outputDir, { recursive: true })
  const jsonPath = join(options.outputDir, 'reconciliation.json')
  const reportPath = join(options.outputDir, 'reconciliation.md')
  await writeAtomic(jsonPath, `${JSON.stringify(report, null, 2)}\n`, deps)
  await writeAtomic(reportPath, renderReconciliationMarkdown(report), deps)
  return { ...report, jsonPath, reportPath }
}
