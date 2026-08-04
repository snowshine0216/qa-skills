import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runConfluenceSync } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs'

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

export const createFixtureSyncAdapter = ({ stepDelay = 80 } = {}) => async ({ update }) => {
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
    snapshot_id: 'sha256:fixture-release-26.08', counts: { writes: 0, downloads: 0 }, artifacts: [],
  }
}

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
