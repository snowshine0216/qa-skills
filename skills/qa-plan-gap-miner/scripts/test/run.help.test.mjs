// skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'

describe('run.sh --help / no args (AC-CLI-1..2)', () => {
  it('--help exits 0 with usage', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Usage:/)
    expect(r.stdout).toMatch(/<ISSUE_KEY>/)
    expect(r.stdout).toMatch(/--resume/)
    expect(r.stdout).toMatch(/--backfill/)
  })

  it('zero args exits 1 with stderr error', () => {
    const r = spawnSync('bash', [RUN_SH], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/ISSUE_KEY|--backfill/)
  })
})
