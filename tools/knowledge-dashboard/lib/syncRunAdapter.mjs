import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runConfluenceSync } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs'

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

export const createFixtureSyncAdapter = ({ stepDelay = 80 } = {}) => async ({ update }) => {
  const stages = [
    ['discovery', 8, 1], ['page-mirror', 30, 5], ['attachment-download', 52, 9],
    ['xmind-conversion', 72, 12], ['classification-indexing', 92, 17],
  ]
  for (const [stage, percent, completed] of stages) {
    await delay(stepDelay)
    await update({ stage, percent, completed, total: 17, workers: { pages: 4, attachments: 2, xmind: 2 } })
  }
  return { status: 'complete', stage: 'complete', percent: 100, completed: 17, total: 17, blockers: [] }
}

export const createCliSyncAdapter = ({ repoRoot, stateRoot }) => async ({ source_id, release, run_id, update, mode }) => {
  await mkdir(join(stateRoot, 'reports'), { recursive: true })
  const report = join(stateRoot, 'reports', `${run_id}.json`)
  await update({ stage: 'discovery', percent: 5, completed: 0, total: 17 })
  const result = await runConfluenceSync({
    sourceId: source_id, release, runId: run_id, mode: mode === 'start' ? undefined : mode, reportPath: report,
    onProgress: event => update({
      ...event,
      percent: ({ discovery: 10, 'page-mirror': 20, 'attachment-download': 50, 'xmind-conversion': 72, 'classification-indexing': 90 })[event.stage],
    }),
  })
  await update({ stage: 'classification-indexing', percent: 92, completed: result.report.counts.terminally_accounted, total: result.report.counts.frozen_discovered })
  const persisted = JSON.parse(await readFile(report, 'utf8'))
  return {
    status: persisted.status === 'partial' ? 'partial' : 'complete', stage: 'complete', percent: 100,
    completed: persisted.counts.terminally_accounted, total: persisted.counts.frozen_discovered,
    blockers: persisted.attachment_inventory.filter(item => item.release_gate_impact === true), report,
  }
}
