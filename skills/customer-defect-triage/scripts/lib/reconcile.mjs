import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getJiraConfig } from '../../../../lib/env.mjs'
import {
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getJiraFields,
  searchJqlPages,
} from '../../../../lib/jira/client.mjs'
import { buildOpenScopeJql, resolveRequiredFields } from './jira-source.mjs'
import { normalizeSourceRecordV2 } from './source-record.mjs'
import { evaluateSourceMembership } from './source-policy.mjs'
import { candidateCommitAuthoredAt, loadLiveSourceApproval } from './live-source-approval.mjs'
import { requireExactSourceScope } from './source-scope.mjs'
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
  assigneeDisplayName: null,
  updated: issue.fields.updated,
  sourceRevision: issue.fields.updated,
})

export const describePersistedRecord = (record) => ({
  issueKey: record.issueKey,
  commentCount: record.comments.length,
  changelogCount: record.changelog.length,
  assigneeAccountId: record.fields.assignee?.accountId ?? null,
  assigneeDisplayName: null,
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

const candidateView = ({ issue, comments, changelog, sourceRevision, membership, excludedProjectCount, commit }) => ({
  key: issue.key,
  project: issue.fields.project?.key ?? null,
  sourceRevision,
  escalated: membership.escalated,
  unscheduled: membership.unscheduled,
  supportOnly: membership.supportOnly,
  inTriage: membership.inTriage,
  membershipReason: membership.reason,
  commentCount: comments.length,
  changelogCount: changelog.length,
  excludedProjectCount,
  candidateCommit: commit,
})

export const renderCandidateMarkdown = (report) => [
  '# Stage 1 Candidate Customer Issues', '', `commit: ${report.commit}`, '',
  `candidateJsonSha256: ${report.candidateJsonSha256}`, `reconciliationJsonSha256: ${report.reconciliationJsonSha256}`, '',
  '| Key | Project | Source revision | Escalated | Unscheduled | Support only | In triage | Reason | Comments | Changelog | Excluded projects | Candidate commit |',
  '|---|---|---|---:|---:|---:|---:|---|---:|---:|---:|---|',
  ...report.candidates.map((item) => `| ${item.key} | ${item.project} | ${item.sourceRevision} | ${item.escalated} | ${item.unscheduled} | ${item.supportOnly} | ${item.inTriage} | ${item.membershipReason} | ${item.commentCount} | ${item.changelogCount} | ${item.excludedProjectCount} | ${item.candidateCommit} |`),
  '',
].join('\n')

export const renderReconciliationMarkdown = (report) => [
  '# Stage 1 Jira Reconciliation',
  '',
  `commit: ${report.commit ?? 'unbound'}`,
  `Generated: ${report.generatedAt}`,
  `candidateJsonSha256: ${report.candidateJsonSha256}`,
  `reconciliationJsonSha256: ${report.reconciliationJsonSha256}`,
  '',
  `- Issue count: ${report.issueCount}`,
  `- Mismatch count: ${report.mismatchCount}`,
  `- Missing keys: ${report.missingKeys.join(', ') || 'None'}`,
  `- Extra keys: ${report.extraKeys.join(', ') || 'None'}`,
  '',
  `- Excluded project count: ${report.excludedProjectCount ?? 0}`,
  '',
  '| Issue | Comments | Changelog | Source revision |',
  '|---|---:|---:|---|',
  ...report.records.map((record) => `| ${record.issueKey} | ${record.commentCount} | ${record.changelogCount} | ${record.sourceRevision} |`),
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

const atOrAfter = (value, threshold) => Number.isFinite(Date.parse(value)) &&
  Number.isFinite(Date.parse(threshold)) && Date.parse(value) >= Date.parse(threshold)

const defaultSourceConfig = async () =>
  JSON.parse(await readFile(new URL('../../config/jira-source.json', import.meta.url), 'utf8'))

export async function runLiveReconciliation(options, overrides = {}) {
  const deps = {
    getJiraConfig, getJiraFields, getIssue, getAllIssueComments, getAllIssueChangelog, searchJqlPages,
    writeSourceRecord, readFile, mkdir, rename, writeFile, nonce: randomUUID,
    sourceConfig: defaultSourceConfig,
    now: () => new Date().toISOString(), currentCommit: () => null, candidateCommitAuthoredAt,
    loadLiveSourceApproval,
    ...overrides,
  }
  const config = deps.getJiraConfig()
  const sourceConfig = await deps.sourceConfig()
  requireExactSourceScope(sourceConfig.projects)
  if (options.live) requireExactSourceScope(options.projects)
  const commit = deps.currentCommit()
  const liveApproval = options.live ? await deps.loadLiveSourceApproval({ commit }, overrides) : null
  if (options.live && (typeof commit !== 'string' || !/^[0-9a-f]{40}$/i.test(commit))) {
    throw new Error('Live reconciliation requires an exact 40-character candidate commit')
  }
  const generatedAt = deps.now()
  const authoredAt = options.live ? await deps.candidateCommitAuthoredAt(commit) : null
  if (options.live && !atOrAfter(generatedAt, authoredAt)) {
    throw new Error('Live reconciliation E1 must be generated at or after the candidate commit')
  }
  const fields = await deps.getJiraFields(config)
  resolveRequiredFields(fields, sourceConfig.requiredFields)
  const keys = options.live
    ? (await deps.searchJqlPages(config, { jql: buildOpenScopeJql({ ...sourceConfig, projects: options.projects }), fields: ['key'], maxResults: 100 })).issues.map(({ key }) => key)
    : options.keys
  const rawSources = await Promise.all(keys.map((key) => hydrate(config, key, deps)))
  if (options.live && rawSources.some(({ issue }) => !options.projects.includes(issue.fields.project?.key))) {
    throw new Error('Live reconciliation returned an excluded project')
  }
  const sourceDir = join(options.outputDir, 'source-records')
  const stored = await Promise.all(rawSources.map((source) =>
    deps.writeSourceRecord(sourceDir, normalizeSourceRecordV2({
      ...source, catalog: sourceConfig.requiredFields, policy: sourceConfig,
    }))))
  if (stored.some(({ path }) => path == null)) {
    throw new Error('Source record quarantine prevents reconciliation publication')
  }
  const persisted = await Promise.all(stored.map(async ({ path }) =>
    JSON.parse(await deps.readFile(path, 'utf8'))))
  const expected = rawSources.map(describeRawSource)
  const records = persisted.map(describePersistedRecord).sort((a, b) =>
    a.issueKey.localeCompare(b.issueKey))
  const comparison = compareSourceSets(expected, records)
  const candidates = rawSources.map(({ issue, comments, changelog }) => candidateView({
    issue, comments, changelog, sourceRevision: issue.fields.updated,
    membership: evaluateSourceMembership({ issue, comments, policy: {
      issueType: sourceConfig.issueType, projects: sourceConfig.projects,
      affectedCustomersField: sourceConfig.requiredFields.affectedCustomers.fieldId,
      executiveEscalationField: sourceConfig.requiredFields.executiveEscalation?.fieldId,
      releaseField: sourceConfig.requiredFields.release.fieldId,
      supportActorRegistry: liveApproval?.registry ?? sourceConfig.supportActorRegistry,
      supportApproval: liveApproval?.approval ?? sourceConfig.supportApproval,
      validatedSupportApproval: liveApproval?.validated,
    } }),
    excludedProjectCount: options.live
      ? rawSources.filter(({ issue: item }) => !options.projects.includes(item.fields.project?.key)).length
      : 0,
    commit: typeof commit === 'string' && /^[0-9a-f]{40}$/i.test(commit) ? commit : null,
  })).sort((a, b) => a.key.localeCompare(b.key))
  if (options.live && candidates.some(({ candidateCommit }) => candidateCommit == null)) {
    throw new Error('Live reconciliation requires an exact 40-character candidate commit')
  }
  const report = {
    schemaVersion: 1,
    generatedAt,
    issueCount: records.length,
    ...comparison,
    commit,
    projects: options.projects ?? sourceConfig.projects,
    excludedProjectCount: candidates[0]?.excludedProjectCount ?? 0,
    candidates,
    records,
  }

  await deps.mkdir(options.outputDir, { recursive: true })
  const reconciliationContent = `${JSON.stringify(report, null, 2)}\n`
  const candidateContent = `${JSON.stringify({ commit, candidates }, null, 2)}\n`
  const rendered = {
    ...report,
    candidateJsonSha256: createHash('sha256').update(candidateContent).digest('hex'),
    reconciliationJsonSha256: createHash('sha256').update(reconciliationContent).digest('hex'),
  }
  const jsonPath = join(options.outputDir, 'reconciliation.json')
  const reportPath = join(options.outputDir, 'reconciliation.md')
  const candidateJsonPath = join(options.outputDir, 'candidate-customer-issues.json')
  const candidateMarkdownPath = join(options.outputDir, 'candidate-customer-issues.md')
  await writeAtomic(jsonPath, reconciliationContent, deps)
  await writeAtomic(reportPath, renderReconciliationMarkdown(rendered), deps)
  await writeAtomic(candidateJsonPath, candidateContent, deps)
  await writeAtomic(candidateMarkdownPath, renderCandidateMarkdown(rendered), deps)
  return { ...report, jsonPath, reportPath, candidateJsonPath, candidateMarkdownPath }
}
