// skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// These two spawns were bounded at 10000ms by eye, and that bound was too tight:
// the no-args spec passed 3/3 in isolation and failed at 10006ms under load, i.e.
// `bash run.sh` with no arguments occasionally needs longer than its own bound
// allows. It was the smallest instance of the unmeasured-bound problem, and it is
// now on the measured class bound like every other bash child in the repo — 60000,
// derived in test-support/childTimeouts.mjs from 119 samples across three load
// levels. The 65000ms budgets below are that bound plus the gate's setup headroom.

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'

describe('run.sh --help / no args (AC-CLI-1..2)', () => {
  it('--help exits 0 with usage', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Usage:/)
    expect(r.stdout).toMatch(/<ISSUE_KEY>/)
    expect(r.stdout).toMatch(/--resume/)
    expect(r.stdout).toMatch(/--backfill/)
    expect(r.stdout).toMatch(/--from-plan-comparison/)
    expect(r.stdout).toMatch(/--output/)
  }, 65000)

  it('zero args exits 1 with stderr error', () => {
    const r = spawnSync('bash', [RUN_SH], { cwd: REPO_ROOT, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/ISSUE_KEY|--backfill/)
  }, 65000)
})
