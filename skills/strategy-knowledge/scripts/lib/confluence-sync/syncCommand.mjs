import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverReleasePages } from './discovery.mjs'
import { buildSourceManifest, computeManifestDelta, renderDeltaMarkdown } from './manifest.mjs'
import { createQueue, queueCounts, queueItemsForMode, transitionQueue } from './queueState.mjs'
import { createFixtureAdapter, createLiveAdapter } from './sourceAdapters.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'
import {
  combinedPageRecords, countsFor, runAttachmentWorkers, runPageWorkers, terminalPageRecord,
} from './syncWorkers.mjs'
import { loadSourceRegistry, resolveSource } from '../config/sourceRegistry.mjs'

const moduleDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(moduleDir, '../../../../..')
const readJsonIfPresent = async path => existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : null
const runIdFrom = timestamp => timestamp.replace(/[-:.]/g, '').replace('Z', 'Z')

const createQueueCoordinator = async (path, initialQueue) => {
  let queue = initialQueue
  let chain = Promise.resolve()
  await atomicWriteJson(path, queue)
  return {
    transition: (id, status, patch = {}) => {
      chain = chain.then(async () => {
        queue = transitionQueue(queue, id, status, patch)
        await atomicWriteJson(path, queue)
      })
      return chain
    },
    value: async () => { await chain; return queue },
  }
}

const mergePageRecords = (previous, nextRows) => {
  const nextById = new Map(nextRows.map(page => [String(page.page_id), page]))
  return [
    ...(previous?.pages ?? []).filter(page => !nextById.has(String(page.page_id))),
    ...nextRows,
  ]
}

const sameRunScope = (left, right) => (
  left.run_id === right.run_id
  && left.source_id === right.source_id
  && left.release === right.release
  && (left.feature ?? null) === (right.feature ?? null)
)

const hasMaterialDelta = delta => ['new', 'changed', 'failed', 'tombstoned']
  .some(key => (delta.counts[key] ?? 0) > 0)

export async function runConfluenceSync(options = {}) {
  const registry = loadSourceRegistry(options.configPath)
  const source = resolveSource(registry, options.sourceId)
  const release = options.release ?? source.pilot_release
  const outputDir = options.outputDir ?? join(repoRoot, 'knowledge', 'sources', source.id)
  const manifestPath = join(outputDir, 'manifest.json')
  const previous = await readJsonIfPresent(manifestPath)
  const adapter = options.fixtureDir
    ? await createFixtureAdapter(options.fixtureDir)
    : createLiveAdapter({ source, env: options.env, fetchImpl: options.fetchImpl, confluenceBin: options.confluenceBin })
  if (options.dryRun) {
    const pages = await adapter.listPages(release)
    const discovery = discoverReleasePages({ pages, source, release, previousManifest: previous })
    const scoped = options.feature
      ? discovery.records.filter(record => record.feature_key === options.feature.toUpperCase())
      : discovery.records
    const pagesForPreview = scoped.map(terminalPageRecord)
    const manifest = buildSourceManifest({ sourceId: source.id, release, pages: pagesForPreview, tombstones: discovery.tombstones })
    const delta = computeManifestDelta(previous, manifest)
    const report = { mode: 'dry-run', counts: { ...delta.counts, writes: 0, downloads: 0 } }
    if (options.reportPath) await atomicWriteJson(options.reportPath, report)
    return { manifest, report }
  }

  const timestamp = (options.now ?? (() => new Date().toISOString()))()
  const runId = options.runId ?? runIdFrom(timestamp)
  const defaultRunRoot = options.outputDir
    ? join(outputDir, '.runs')
    : join(repoRoot, 'output', 'strategy-knowledge', 'confluence-sync')
  const runDir = options.runDir ?? join(defaultRunRoot, runId)
  const scratchDir = join(runDir, 'scratch')
  await mkdir(scratchDir, { recursive: true })
  const runPath = join(runDir, 'run.json')
  const queuePath = join(runDir, 'queue.json')
  const discoveryPath = join(runDir, 'discovery.json')
  const existingRun = options.mode ? await readJsonIfPresent(runPath) : null
  const existingQueue = options.mode ? await readJsonIfPresent(queuePath) : null
  const existingDiscovery = options.mode ? await readJsonIfPresent(discoveryPath) : null
  if (options.mode && (!existingRun || !existingQueue || !existingDiscovery)) {
    throw new Error(`${options.mode} run not found: ${runId}`)
  }
  const runMetadata = {
    schema_version: 1,
    run_id: runId,
    source_id: source.id,
    release,
    feature: options.feature?.toUpperCase() ?? null,
  }
  if (existingRun && !sameRunScope(existingRun, runMetadata)) {
    throw new Error(`resume scope mismatch for run: ${runId}`)
  }
  if (!existingRun) await atomicWriteJson(runPath, runMetadata)
  const discovery = existingDiscovery ?? discoverReleasePages({
    pages: await adapter.listPages(release),
    source,
    release,
    previousManifest: previous,
  })
  if (!existingDiscovery) await atomicWriteJson(discoveryPath, discovery)
  const scoped = options.feature
    ? discovery.records.filter(record => record.feature_key === options.feature.toUpperCase())
    : discovery.records
  const initialItems = scoped.map(record => ({
    id: record.page_id,
    status: ['restricted', 'excluded'].includes(record.discovery_status) ? record.discovery_status : 'pending',
  }))
  const initialQueue = existingQueue ?? createQueue({ runId, items: initialItems })
  const coordinator = await createQueueCoordinator(queuePath, initialQueue)
  const selectedIds = options.mode
    ? new Set(queueItemsForMode(initialQueue, options.mode).map(item => item.id))
    : new Set(scoped.map(record => record.page_id))
  const runnable = scoped.filter(record => (
    selectedIds.has(record.page_id) && !['restricted', 'excluded'].includes(record.discovery_status)
  ))
  const pagePool = await runPageWorkers({ records: runnable, adapter, outputDir, source, scratchDir, queueCoordinator: coordinator })
  const attachmentPool = await runAttachmentWorkers({ pageResults: pagePool.results, adapter, outputDir, source, scratchDir })
  for (const result of pagePool.results.filter(result => !result.error)) {
    const attachmentFailures = attachmentPool.results
      .filter(row => row.page.page_id === result.page.page_id && row.error)
    const attachmentFailure = attachmentFailures.length > 0
    await coordinator.transition(result.page.page_id, attachmentFailure ? 'failed' : 'prepared', {
      attempts: result.attempts,
      retryable: attachmentFailure && attachmentFailures.every(row => row.error.retryable === true),
    })
  }
  const terminal = scoped
    .filter(record => ['restricted', 'excluded'].includes(record.discovery_status))
    .map(terminalPageRecord)
  const refreshed = [...combinedPageRecords(pagePool.results, attachmentPool.results, outputDir), ...terminal]
  const pagesForManifest = mergePageRecords(previous, refreshed)
  const manifest = buildSourceManifest({ sourceId: source.id, release, pages: pagesForManifest, tombstones: discovery.tombstones })
  const delta = computeManifestDelta(previous, manifest)
  const queueBeforeCommit = await coordinator.value()
  const report = {
    schema_version: 1,
    run_id: runId,
    source_id: source.id,
    release,
    mode: options.mode ?? 'sync',
    status: countsFor({ manifest, delta, pageResults: pagePool.results, attachmentResults: attachmentPool.results }).unresolved_failures === 0 ? 'complete' : 'partial',
    snapshot_id: manifest.snapshot_id,
    counts: countsFor({ manifest, delta, pageResults: pagePool.results, attachmentResults: attachmentPool.results }),
    workers: {
      page_limit: source.sync.page_workers,
      attachment_limit: source.sync.attachment_workers,
      page_max: pagePool.max_concurrency,
      attachment_max: attachmentPool.max_concurrency,
    },
    queue: queueCounts(queueBeforeCommit),
  }
  const writeManifest = options.writeManifest ?? (value => atomicWriteJson(manifestPath, value))
  await atomicWriteJson(join(outputDir, 'snapshots', `${manifest.snapshot_id.slice(7)}.json`), manifest)
  await writeManifest(manifest)
  for (const item of queueBeforeCommit.items.filter(item => item.status === 'prepared')) {
    await coordinator.transition(item.id, 'completed')
  }
  const queue = await coordinator.value()
  report.queue = queueCounts(queue)
  await atomicWriteJson(join(runDir, 'summary.json'), report)
  await writeFile(join(runDir, 'delta-report.md'), renderDeltaMarkdown(delta), 'utf8')
  if (options.reportPath) {
    await atomicWriteJson(options.reportPath, report)
    if (hasMaterialDelta(delta)) {
      await writeFile(join(dirname(options.reportPath), 'delta-report.md'), renderDeltaMarkdown(delta), 'utf8')
    }
  }
  return { manifest, report, delta, queue }
}
