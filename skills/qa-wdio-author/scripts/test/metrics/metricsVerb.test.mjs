// `run.sh metrics <run-dir> [--dry-run]` rewrites the wdio_author_run record on demand (SPEC-author-metrics).
// Subprocess smoke tests through the real run.sh entry, on temp run folders.
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { readTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { RUN_ID } from './fixtures.mjs'
import { haltedResumedRun } from './runFolder.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const RUN_SH = resolve(HERE, '..', '..', 'run.sh')

const runSh = (args, env) => spawnSync('bash', [RUN_SH, 'metrics', ...args], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const metricsFiles = (runDir) => (existsSync(join(runDir, 'metrics'))
  ? readdirSync(join(runDir, 'metrics')).filter((f) => f.endsWith('.json')) : [])

const withRun = (body) => {
  const folder = haltedResumedRun()
  try {
    body(folder)
  } finally {
    rmSync(folder.base, { recursive: true, force: true })
  }
}

describe('run.sh metrics', () => {
  it('writes the record and prints its path', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => withRun(({ runDir, env }) => {
    const result = runSh([runDir], env)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stderr).toBe('')
    expect(JSON.parse(result.stdout).written).toMatch(/metrics\/.+\.json$/)
    const [one] = readTaskMetrics(runDir)
    expect(one.errors).toEqual([])
    expect(one.record).toMatchObject({ task_id: `wdio_author:${RUN_ID}`, agent_verdict: 'halted', attempt: 2 })
  }))

  it('--dry-run prints the record JSON and writes nothing', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => withRun(({ runDir, env }) => {
    const result = runSh([runDir, '--dry-run'], env)
    expect(result.status, result.stderr).toBe(0)
    const out = JSON.parse(result.stdout)
    expect(out).toMatchObject({ dryRun: true, record: { task_type: 'wdio_author_run', run_id: RUN_ID } })
    expect(metricsFiles(runDir)).toEqual([])
  }))

  it('a run it cannot record is a warning with exit 0', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => withRun(({ base, env }) => {
    const bare = join(base, 'output', 'qa-wdio-author', 'FEAT-9', 'runs', 'bare-run')
    mkdirSync(bare, { recursive: true })
    const result = runSh([bare], env)
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stderr.trim()).warning).toMatch(/no record written/)
    expect(metricsFiles(bare)).toEqual([])
  }))

  it('refuses a missing folder, a folder outside output/qa-wdio-author/, or no argument (exit 2)', { timeout: 3 * NODE_TIMEOUT_MS + 5000 }, () => withRun(({ base, env }) => {
    expect(runSh([join(base, 'nope')], env).status).toBe(2)
    const outside = join(base, 'elsewhere', 'FEAT-9', 'runs', 'r1')
    mkdirSync(outside, { recursive: true })
    const refused = runSh([outside], env)
    expect(refused.status).toBe(2)
    expect(JSON.parse(refused.stderr.trim()).error).toMatch(/output\/qa-wdio-author/)
    const none = runSh([], env)
    expect(none.status).toBe(2)
    expect(JSON.parse(none.stderr.trim()).error).toMatch(/usage/i)
  }))
})
