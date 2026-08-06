import { relative } from 'node:path'
import { mirrorAttachmentVersion, mirrorPageVersion } from './mirror.mjs'
import { runWithRetry } from './retryPolicy.mjs'
import { runWorkerPool } from './workerPool.mjs'

const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

const retryOptions = source => ({
  maxAttempts: source.sync.max_attempts,
  initialBackoffMs: source.sync.initial_backoff_ms,
  maxBackoffMs: source.sync.max_backoff_ms,
  sleep,
})

const relativeRecord = (root, record) => ({
  ...record,
  body_path: relative(root, record.body_path),
  attachments: (record.attachments ?? []).map(attachment => ({
    ...attachment,
    blob_path: attachment.blob_path,
  })),
})

const terminalRecord = record => ({
  page_id: record.page_id,
  title: record.title,
  version: record.version,
  status: record.discovery_status,
  body_sha256: null,
  attachments: [],
})

export const terminalPageRecord = terminalRecord

export async function runPageWorkers({ records, adapter, outputDir, source, release, scratchDir, queueCoordinator }) {
  return runWorkerPool(records, {
    limit: source.sync.page_workers,
    keyOf: result => result.page.page_id,
    worker: async page => {
      await queueCoordinator.transition(page.page_id, 'running')
      try {
        const bodyResult = await runWithRetry(() => adapter.loadBody(page, scratchDir), retryOptions(source))
        const attachments = await adapter.listAttachments(page)
        const mirrored = await mirrorPageVersion(outputDir, source.id, page, bodyResult.value, release)
        return { page, mirrored, attachments, attempts: bodyResult.attempts }
      } catch (error) {
        await queueCoordinator.transition(page.page_id, 'failed', {
          attempts: error.attempts ?? 1,
          retryable: error.retryable ?? false,
          error: error.message,
        })
        return { page, error }
      }
    },
  })
}

export async function runAttachmentWorkers({ pageResults, adapter, outputDir, source, release, scratchDir }) {
  const items = pageResults.flatMap(result => result.error ? [] : (
    result.attachments.map(attachment => ({ page: result.page, attachment }))
  ))
  return runWorkerPool(items, {
    limit: source.sync.attachment_workers,
    keyOf: result => `${result.page.page_id}:${result.attachment.id}`,
    worker: async item => {
      try {
        const loaded = await runWithRetry(
          () => adapter.loadAttachment(item.attachment, item.page, scratchDir),
          retryOptions(source),
        )
        const mirrored = await mirrorAttachmentVersion(
          outputDir, source.id, item.page, item.attachment, async () => loaded.value, release,
        )
        return { ...item, ...mirrored, attempts: loaded.attempts }
      } catch (error) {
        return { ...item, error }
      }
    },
  })
}

export const combinedPageRecords = (pageResults, attachmentResults, outputDir) => pageResults.map(result => {
  if (result.error) return { ...terminalRecord(result.page), status: 'failed', error: result.error.message }
  const attachments = attachmentResults
    .filter(row => row.page.page_id === result.page.page_id)
    .map(row => row.error
      ? { attachment_id: String(row.attachment.id), status: 'failed', error: row.error.message }
      : row.record)
  return relativeRecord(outputDir, {
    page_id: result.page.page_id,
    title: result.page.title,
    version: result.page.version,
    status: 'mirrored',
    body_path: result.mirrored.body_path,
    body_sha256: result.mirrored.body_sha256,
    attachments,
  })
})

export const countsFor = ({ manifest, delta, pageResults, attachmentResults }) => ({
  ...manifest.counts,
  page_bodies: pageResults.filter(result => !result.error).length,
  attachment_manifests: attachmentResults.filter(result => !result.error).length,
  unresolved_failures: pageResults.filter(result => result.error).length
    + attachmentResults.filter(result => result.error).length,
  writes: pageResults.reduce((sum, result) => sum + (result.mirrored?.writes ?? 0), 0)
    + attachmentResults.reduce((sum, result) => sum + (result.writes ?? 0), 0),
  downloads: attachmentResults.reduce((sum, result) => sum + (result.downloads ?? 0), 0),
  ...delta.counts,
})
