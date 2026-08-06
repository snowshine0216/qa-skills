import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runConfluenceSync } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs'
import { referenceId } from './referenceReader.mjs'

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const exactChild = source => ({
  ...source,
  target_key: source.target_key ?? `${source.source_id}/${source.release}`,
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

export const createCliSyncAdapter = ({ roots }) => async ({ source_id, release, run_id, runDir, operationLease, update, mode }) => {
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
