import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..') // skills/qa-plan-orchestrator
const RUN_EVAL = resolve(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

describe('run-eval.mjs --run-dir preflight', () => {
  it('exits with a clear error when --run-dir has no task.json', () => {
    const empty = mkdtempSync(join(tmpdir(), 'runeval-no-task-'))
    toCleanup.push(empty)
    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--case', 'BCIN-7289', '--run-dir', empty, '--allow-stale'],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--run-dir/)
    expect(result.stderr).toMatch(/task\.json/)
  })
})
