import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runConfluenceSync } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs'
import { createLiveAdapter } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/sourceAdapters.mjs'
import { referenceId } from './referenceReader.mjs'
import { codePointCompare, compareRelease, targetKey } from './syncTargets.mjs'

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const exactChild = source => ({
  ...source,
  target_key: source.target_key ?? targetKey(source),
  runDir: source.runDir ?? null,
})

export const createFixtureSyncAdapter = ({ stepDelay = 20 } = {}) => async ({ update }) => {
  const stages = [
    ['S1', 'Freeze scope', 12, 17], ['S2', 'Mirror evidence', 38, 17],
    ['S3', 'Convert and diagnose', 62, 17], ['S4', 'Derive candidates', 84, 17],
    ['S5', 'Index and finalize', 100, 17],
  ]
  for (const [phase_id, phase_name, percent, completed] of stages) {
    await delay(stepDelay)
    await update({ phase_id, phase_name, percent, completed, total: 17, workers: { pages: 4, attachments: 2, xmind: 2 } })
  }
  return {
    status: 'awaiting-review', percent: 100, completed: 17, total: 17, blockers: [],
    snapshot_id: 'sha256:fixture-release-26.08', counts: { writes: 5, downloads: 0 }, artifacts: [],
    items: [
      ['BCIN-8038', 'Multi-selection snapshots', 'unchanged', null, false],
      ['BCIN-8324', 'Save As execution state', 'changed', null, false],
      ['BCIN-8337', 'Advanced Sort metrics', 'changed', null, false],
      ['XF-error-dismiss', 'Dismissible error recovery', 'changed', null, false],
      ['session-timeout', 'Session timeout runbook', 'changed', null, false],
      ['BCVE-6124', 'Google Map XMind', 'blocked', 'XMind attachment is incomplete; replace the source attachment and retry.', true],
      ['snapshot-email', 'Snapshot email facade', 'conflict', 'Candidate conflicts with preserved product-specific retry behavior.', true],
    ].map(([item_id, title, state, diagnosis, retry_eligible]) => ({
      item_id, title, source_id: 'cqt-feature-qa', release: '26.08', state, diagnosis,
      retry_eligible, resume_eligible: state === 'blocked', produced_artifacts: state === 'changed' ? [`proposal:${item_id}`] : [],
      references: [{ reference_id: referenceId('knowledge', 'runs/sync-all-a193/manifest.json'), label: 'knowledge/runs/sync-all-a193/manifest.json' }],
    })),
  }
}

export const createDiscoveryAdapter = ({ configured }) => async ({ configured: sources = configured }) => sources.map(exactChild)

const comparePage = (left, right) => {
  const a = String(left); const b = String(right)
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const numeric = BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : a.length - b.length
    if (numeric) return numeric
  }
  return codePointCompare(a, b)
}
const compareChildren = (left, right) => codePointCompare(left.source_id, right.source_id)
  || compareRelease(left.release, right.release)
  || comparePage(left.page_id, right.page_id)
  || codePointCompare(left.title, right.title)

const typedDiscoveryError = (source, error, diagnostics = []) => {
  const wrapped = new Error(`Release discovery failed for source "${source.id}": ${error.message}`, { cause: error })
  wrapped.code = error.code ?? diagnostics[0]?.code ?? 'SYNC_DISCOVERY_FAILED'
  wrapped.details = {
    source_id: source.id, root_page_id: source.root_page_id,
    operation: 'listReleaseFolders', ...error.details,
  }
  wrapped.diagnostics = error.diagnostics ?? diagnostics
  return wrapped
}

const malformedDiscovery = source => {
  const error = new Error(`Malformed release-folder discovery response for source "${source.id}"`)
  error.code = 'MALFORMED_RELEASE_DISCOVERY'
  return error
}

const childrenFor = (source, folders) => folders.map(folder => ({
  source_id: source.id, release: folder.release_key,
  target_key: targetKey({ source_id: source.id, release: folder.release_key }),
  page_id: String(folder.page_id), title: String(folder.title),
}))

export const createCliSyncAdapter = ({ roots, sources = [] }) => {
  const configuredSources = Object.freeze([...sources])
  const liveAdapters = new Map()
  const liveAdapterFor = source => {
    if (!liveAdapters.has(source.id)) liveAdapters.set(source.id, createLiveAdapter({ source }))
    return liveAdapters.get(source.id)
  }
  const discover = async () => {
    const children = await Promise.all(configuredSources.map(async source => {
      try {
        const result = await liveAdapterFor(source).listReleaseFolders()
        if (!Array.isArray(result?.folders) || !Array.isArray(result?.diagnostics)) throw malformedDiscovery(source)
        if (result.diagnostics.length) throw typedDiscoveryError(source, new Error('Release-folder diagnostics reported'), result.diagnostics)
        return childrenFor(source, result.folders)
      } catch (error) {
        if (error.details?.source_id === source.id) throw error
        throw typedDiscoveryError(source, error)
      }
    }))
    return children.flat().sort(compareChildren)
  }
  const start = async ({ source_id, release, run_id, runDir, operationLease, update, mode }) => {
    await mkdir(runDir, { recursive: true })
    const report = join(runDir, 'report.json')
    const result = await runConfluenceSync({
      mainRoot: roots.mainRoot, sourceId: source_id, release, runId: run_id, runDir,
      mode: mode === 'start' ? undefined : mode, reportPath: report, operationLease,
      onProgress: event => update({
        ...event,
        percent: ({ S1: 12, S2: 38, S3: 62, S4: 84, S5: 96 })[event.phase_id],
      }),
    })
    const persisted = JSON.parse(await readFile(report, 'utf8'))
    return {
      status: persisted.status, percent: 100,
      completed: persisted.counts.terminally_accounted, total: persisted.counts.frozen_discovered,
      blockers: persisted.attachment_inventory.filter(item => item.release_gate_impact === true),
      snapshot_id: persisted.snapshot_id,
      counts: persisted.counts, corpus: persisted.corpus,
      artifacts: [], report: 'report.json', workers: persisted.workers,
    }
  }
  return Object.freeze({ start, discover })
}
