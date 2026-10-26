import { join } from 'node:path'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readRunText, parseRun } from '../../../../../lib/qa-plans/readRun.mjs'
import { summarizeRuns, timestamp } from '../../../../../lib/qa-plans/run-reader/readRuns.mjs'
import { qaPlansRead } from '../sources/qa-plans-adapter.mjs'
import { inWindow } from '../daily/window.mjs'
const coherent = summary => {
  const rows = summary.filter(row => row.priority === 'All')
  if (rows.length !== 1) return false
  const row = rows[0]
  return ['pass', 'fail', 'blocked', 'notRun', 'total'].every(key => Number.isSafeInteger(row[key]) && row[key] >= 0) &&
    row.pass + row.fail + row.blocked + row.notRun === row.total
}
async function exactRun(root, member, window) {
  const input = await readRunText(join(root, member.feature, 'runs', member.run))
  const parsed = parseRun(input)
  if (!coherent(parsed.summary)) throw new Error('Missing or inconsistent Summary All TC totals.')
  const startedAt = new Date(timestamp(parsed.header.timestamp, input.filePath)).toISOString()
  if (!inWindow(startedAt, window)) throw new Error('Run changed outside requested interval during acquisition.')
  const run = { ...parsed, feature: member.feature, name: member.run,
    inProgress: ['running', 'paused'].includes(parsed.runState.status) }
  return { ...member, startedAt, runState: run.runState.status, inProgress: run.inProgress,
    summary: summarizeRuns([run]), sourceBytesHash: digestBytes(input.text) }
}
export function historyQaPlansRead(root) {
  const discover = qaPlansRead(root, { requireSummary: true })
  return async window => {
    const read = await discover(window)
    let runs = [], skipped = [...read.skipped]
    for (const member of read.runs) {
      try { runs = [...runs, await exactRun(root, member, window)] }
      catch { skipped = [...skipped, { sourcePath: member.sourcePath, error: 'Run changed or cannot be coherently reread.' }] }
    }
    return { ...read, runs, skipped }
  }
}
