import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { hourlyRunId } from '../scripts/lib/operations/schedule.mjs'
import { runHourRefresh } from '../scripts/lib/deploy/refresh.mjs'
import { gitEnvironment } from '../scripts/lib/deploy/gitEnvironment.mjs'
export { attachLiveSourceProjects } from '../scripts/lib/deploy/buildHour.mjs'
export { notifyAttentionHour, readPreviousHourProjection } from '../scripts/lib/notification/attention-hour.mjs'

const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const WORKTREE = fileURLToPath(new URL('../../..', import.meta.url))

const currentCommit = () => {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: WORKTREE, encoding: 'utf8', env: gitEnvironment(process.env),
  })
  const commit = result.stdout.trim()
  if (result.status !== 0 || !/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error(`git rev-parse failed: ${result.stderr || result.status}`)
  }
  return commit
}

const shanghaiMinute = (iso) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', minute: '2-digit',
}).format(new Date(iso)).padStart(2, '0')

const unusedRunId = async (now, outputDir) => {
  const hourId = hourlyRunId(now)
  try {
    const existing = JSON.parse(await readFile(join(outputDir, 'runs', hourId, 'state.json'), 'utf8'))
    if (existing.status === 'complete') return `${hourId}-${shanghaiMinute(now)}`
  } catch { /* first run this hour */ }
  return hourId
}

export async function refreshHour(options = {}) {
  const outputDir = options.outputDir ?? OUTPUT_DIR
  // Explicit now keeps replay callers deterministic unless they also supply a live clock.
  const clock = options.clock ?? (options.now == null ? () => new Date().toISOString() : () => options.now)
  const now = options.now ?? clock()
  const runId = options.runId ?? await unusedRunId(now, outputDir)
  if (!/^run-\d{4}-\d{2}-\d{2}T\d{2}(?:-\d{2})?$/.test(runId)) throw new Error('Invalid hourly run ID')
  return runHourRefresh({ currentCommit, ...options, outputDir, now, runId, clock })
}

const main = async () => {
  const refreshed = await refreshHour({
    jiraConfig: getJiraConfig(), env: mergeConfig(process.env, loadDotenv()),
  })
  process.stdout.write(`${JSON.stringify({
    status: refreshed.result.status, projectionPath: refreshed.projectionPath,
    rows: refreshed.projection.rows.length, reused: refreshed.reused,
  }, null, 2)}\n`)
}

if (isMainModule(import.meta.url)) {
  await main()
}
