import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverReleasePages } from './discovery.mjs'
import { buildSourceManifest, computeManifestDelta } from './manifest.mjs'
import { createQueue, queueItemsForMode } from './queueState.mjs'
import { createFixtureAdapter, createLiveAdapter } from './sourceAdapters.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'
import { combinedPageRecords, countsFor, runAttachmentWorkers, runPageWorkers, terminalPageRecord } from './syncWorkers.mjs'
import { loadSourceRegistry, resolveSource } from '../config/sourceRegistry.mjs'
import { createQueueCoordinator } from './syncRunState.mjs'

const moduleDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(moduleDir, '../../../../..')
const readJsonIfPresent = async path => existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : null
const runIdFrom = timestamp => timestamp.replace(/[-:.]/g, '').replace('Z', 'Z')

const adapterFor = async (source, options) => options.fixtureDir
  ? createFixtureAdapter(options.fixtureDir)
  : createLiveAdapter({
    source, env: options.env, fetchImpl: options.fetchImpl, confluenceBin: options.confluenceBin,
  })

export async function loadSyncContext(options) {
  const registry = loadSourceRegistry(options.configPath)
  const source = resolveSource(registry, options.sourceId)
  const release = options.release ?? source.pilot_release
  const outputDir = options.outputDir ?? join(repoRoot, 'knowledge', 'sources', source.id)
  const knowledgeRoot = options.knowledgeRoot ?? (
    options.outputDir ? join(outputDir, 'corpus') : join(repoRoot, 'knowledge')
  )
  const manifestPath = join(outputDir, 'manifest.json')
  const waivers = options.waivers ?? (
    await readJsonIfPresent(join(repoRoot, 'knowledge', 'waivers', 'source-corrupt.json'))
  )?.waivers ?? []
  return {
    source, release, outputDir, knowledgeRoot, manifestPath, waivers,
    previous: await readJsonIfPresent(manifestPath),
    adapter: await adapterFor(source, options),
  }
}

const scopedRecords = (records, feature) => feature
  ? records.filter(record => record.feature_key === feature.toUpperCase())
  : records

export async function previewSync({ context, options }) {
  const { adapter, source, release, previous } = context
  const discovery = discoverReleasePages({
    pages: await adapter.listPages(release), source, release, previousManifest: previous,
  })
  const pages = scopedRecords(discovery.records, options.feature).map(terminalPageRecord)
  const manifest = buildSourceManifest({ sourceId: source.id, release, pages, tombstones: discovery.tombstones })
  const delta = computeManifestDelta(previous, manifest)
  const report = { mode: 'dry-run', counts: { ...delta.counts, writes: 0, downloads: 0 } }
  if (options.reportPath) await atomicWriteJson(options.reportPath, report)
  return { manifest, report }
}

const runPaths = (context, options) => {
  const timestamp = (options.now ?? (() => new Date().toISOString()))()
  const runId = options.runId ?? runIdFrom(timestamp)
  const defaultRoot = options.outputDir
    ? join(context.outputDir, '.runs')
    : join(repoRoot, 'output', 'strategy-knowledge', 'confluence-sync')
  const runDir = options.runDir ?? join(defaultRoot, runId)
  return { runId, runDir, scratchDir: join(runDir, 'scratch') }
}

const sameRunScope = (left, right) => (
  left.run_id === right.run_id
  && left.source_id === right.source_id
  && left.release === right.release
  && (left.feature ?? null) === (right.feature ?? null)
)

const loadSavedRun = async (runDir, mode) => {
  if (!mode) return { metadata: null, queue: null, discovery: null }
  const [metadata, queue, discovery] = await Promise.all([
    readJsonIfPresent(join(runDir, 'run.json')),
    readJsonIfPresent(join(runDir, 'queue.json')),
    readJsonIfPresent(join(runDir, 'discovery.json')),
  ])
  if (!metadata || !queue || !discovery) throw new Error(`${mode} run not found: ${runDir.split('/').at(-1)}`)
  return { metadata, queue, discovery }
}

export async function prepareSyncRun({ context, options }) {
  const paths = runPaths(context, options)
  await mkdir(paths.scratchDir, { recursive: true })
  const saved = await loadSavedRun(paths.runDir, options.mode)
  const metadata = {
    schema_version: 1, run_id: paths.runId, source_id: context.source.id,
    release: context.release, feature: options.feature?.toUpperCase() ?? null,
  }
  if (saved.metadata && !sameRunScope(saved.metadata, metadata)) {
    throw new Error(`resume scope mismatch for run: ${paths.runId}`)
  }
  if (!saved.metadata) await atomicWriteJson(join(paths.runDir, 'run.json'), metadata)
  const discovery = saved.discovery ?? discoverReleasePages({
    pages: await context.adapter.listPages(context.release), source: context.source,
    release: context.release, previousManifest: context.previous,
  })
  if (!saved.discovery) await atomicWriteJson(join(paths.runDir, 'discovery.json'), discovery)
  const scoped = scopedRecords(discovery.records, options.feature)
  const items = scoped.map(record => ({
    id: record.page_id,
    status: ['restricted', 'excluded'].includes(record.discovery_status) ? record.discovery_status : 'pending',
  }))
  const initialQueue = saved.queue ?? createQueue({ runId: paths.runId, items })
  return {
    ...paths, discovery, scoped, scopedIds: new Set(scoped.map(row => String(row.page_id))),
    initialQueue, coordinator: await createQueueCoordinator(join(paths.runDir, 'queue.json'), initialQueue),
    mode: options.mode,
  }
}

const selectedIdsFor = run => run.mode
  ? new Set(queueItemsForMode(run.initialQueue, run.mode).map(item => item.id))
  : new Set(run.scoped.map(record => record.page_id))

export async function executeSyncMirror({ context, run, onPagesComplete = async () => {} }) {
  const selectedIds = selectedIdsFor(run)
  const runnable = run.scoped.filter(record => (
    selectedIds.has(record.page_id) && !['restricted', 'excluded'].includes(record.discovery_status)
  ))
  const args = {
    records: runnable, adapter: context.adapter, outputDir: context.outputDir,
    source: context.source, scratchDir: run.scratchDir, queueCoordinator: run.coordinator,
  }
  const pagePool = await runPageWorkers(args)
  await onPagesComplete(pagePool.results.filter(result => !result.error).length)
  const attachmentPool = await runAttachmentWorkers({
    pageResults: pagePool.results, adapter: context.adapter, outputDir: context.outputDir,
    source: context.source, scratchDir: run.scratchDir,
  })
  for (const result of pagePool.results.filter(row => !row.error)) {
    const failures = attachmentPool.results.filter(row => row.page.page_id === result.page.page_id && row.error)
    await run.coordinator.transition(result.page.page_id, failures.length ? 'failed' : 'prepared', {
      attempts: result.attempts,
      retryable: failures.length > 0 && failures.every(row => row.error.retryable === true),
    })
  }
  return { pagePool, attachmentPool }
}

const mergePageRecords = (previous, nextRows) => {
  const nextIds = new Set(nextRows.map(page => String(page.page_id)))
  return [...(previous?.pages ?? []).filter(page => !nextIds.has(String(page.page_id))), ...nextRows]
}

export async function commitSyncMirror({ context, run, execution, options }) {
  const { pagePool, attachmentPool } = execution
  const terminal = run.scoped.filter(row => ['restricted', 'excluded'].includes(row.discovery_status))
    .map(terminalPageRecord)
  const refreshed = [
    ...combinedPageRecords(pagePool.results, attachmentPool.results, context.outputDir), ...terminal,
  ]
  const pages = mergePageRecords(context.previous, refreshed)
  const manifest = buildSourceManifest({
    sourceId: context.source.id, release: context.release, pages, tombstones: run.discovery.tombstones,
  })
  const delta = computeManifestDelta(context.previous, manifest)
  const queueBeforeCommit = await run.coordinator.value()
  const mirrorCounts = countsFor({
    manifest, delta, pageResults: pagePool.results, attachmentResults: attachmentPool.results,
  })
  const writeManifest = options.writeManifest ?? (value => atomicWriteJson(context.manifestPath, value))
  await atomicWriteJson(join(context.outputDir, 'snapshots', `${manifest.snapshot_id.slice(7)}.json`), manifest)
  await writeManifest(manifest)
  for (const item of queueBeforeCommit.items.filter(row => row.status === 'prepared')) {
    await run.coordinator.transition(item.id, 'completed')
  }
  return { manifest, delta, mirrorCounts, queue: await run.coordinator.value() }
}
