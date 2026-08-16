import { randomUUID } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { redactRecord } from './redact-sensitive.mjs'

export const V2_ALLOWED_PATHS = Object.freeze([
  'schemaVersion', 'issueKey', 'sourceRevision', 'sourcePolicyVersion', 'redactionProfileVersion', 'checksum',
  'fields.project.id', 'fields.project.key', 'fields.project.name', 'fields.project.projectTypeKey',
  'fields.assignee.accountId', 'fields.assignee.accountType',
  'fields.status.id', 'fields.status.name', 'fields.status.statusCategory.id',
  'fields.status.statusCategory.key', 'fields.status.statusCategory.name',
  'fields.release.id', 'fields.release.name', 'fields.release.released', 'fields.release.archived',
  'fields.priority.id', 'fields.priority.name', 'fields.issueType.id', 'fields.issueType.name',
  'fields.affectedCustomersPresent', 'fields.latestStatusPresent', 'fields.caseStatusCandidate.id',
  'fields.caseStatusCandidate.value', 'fields.created', 'fields.updated', 'fields.resolutionDate',
  'comments.id', 'comments.author.accountId', 'comments.author.accountType', 'comments.created', 'comments.updated',
  'changelog.id', 'changelog.author.accountId', 'changelog.author.accountType', 'changelog.created',
  'changelog.items.field', 'changelog.items.fieldId',
])

export const sanitizeV2SourceRecord = (sourceRecord) => redactRecord(sourceRecord, { allowedPaths: V2_ALLOWED_PATHS })

const safeIssueKey = (issueKey) => {
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(issueKey ?? '')) {
    throw new Error(`Unsafe Jira issue key: ${issueKey}`)
  }
  return issueKey
}

export async function writeSourceRecord(outputRoot, sourceRecord, overrides = {}) {
  const deps = {
    mkdir, rename, writeFile, nonce: randomUUID,
    ...overrides,
  }
  const issueKey = safeIssueKey(sourceRecord.issueKey)
  const redactionOptions = sourceRecord.schemaVersion === 'customer-defect-triage/source-record/v2'
    ? { allowedPaths: V2_ALLOWED_PATHS } : {}
  const { record, findings, quarantine } = redactRecord(sourceRecord, redactionOptions)
  if (sourceRecord.schemaVersion === 'customer-defect-triage/source-record/v2' && quarantine.required) {
    return { path: null, findings, quarantine }
  }
  const finalPath = join(outputRoot, `${issueKey}.json`)
  const temporaryPath = join(outputRoot, `.${issueKey}.${deps.nonce()}.tmp`)

  await deps.mkdir(outputRoot, { recursive: true })
  await deps.writeFile(temporaryPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  await deps.rename(temporaryPath, finalPath)
  return { path: finalPath, findings, quarantine }
}
