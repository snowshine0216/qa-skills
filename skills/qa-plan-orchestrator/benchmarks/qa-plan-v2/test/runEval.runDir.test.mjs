import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..') // skills/qa-plan-orchestrator
const RUN_EVAL = resolve(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')

describe('run-eval.mjs --run-dir preflight', () => {
  it('exits with a clear error when --run-dir has no task.json', () => {
    const empty = mkdtempSync(join(tmpdir(), 'runeval-no-task-'))
    const result = spawnSync(
      process.execPath,
      [RUN_EVAL, '--case', 'BCIN-7289', '--run-dir', empty, '--allow-stale'],
      { cwd: SKILL_ROOT, encoding: 'utf8' },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--run-dir/)
    expect(result.stderr).toMatch(/task\.json/)
  })
})
