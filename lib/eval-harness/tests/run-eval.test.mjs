import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RUN_EVAL = resolve(REPO_ROOT, 'lib/eval-harness/run-eval.mjs')

describe('run-eval.mjs CLI smoke tests', () => {
  it('--help exits 0 and prints usage with all flags', () => {
    const result = spawnSync(process.execPath, [RUN_EVAL, '--help'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(result.stdout).toContain('--adapter')
    expect(result.stdout).toContain('--cases')
    expect(result.stdout).toContain('--concurrency')
    expect(result.stdout).toContain('--judge-mode')
    expect(result.stdout).toContain('--no-cleanup')
  })

  it('unknown adapter exits 2 with error message', () => {
    const result = spawnSync(process.execPath, [RUN_EVAL, '--adapter', 'nonexistent-adapter'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('nonexistent-adapter')
  })

  it('missing cases file exits 2 with error message', () => {
    const result = spawnSync(process.execPath, [RUN_EVAL, '--cases', '/nonexistent/path/cases.json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(2)
  })
})
