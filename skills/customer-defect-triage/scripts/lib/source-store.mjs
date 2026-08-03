import { randomUUID } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { redactRecord } from './redact-sensitive.mjs'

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
  const { record, findings } = redactRecord(sourceRecord)
  const finalPath = join(outputRoot, `${issueKey}.json`)
  const temporaryPath = join(outputRoot, `.${issueKey}.${deps.nonce()}.tmp`)

  await deps.mkdir(outputRoot, { recursive: true })
  await deps.writeFile(temporaryPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  await deps.rename(temporaryPath, finalPath)
  return { path: finalPath, findings }
}
