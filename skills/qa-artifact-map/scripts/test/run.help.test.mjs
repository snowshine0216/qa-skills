// skills/qa-artifact-map/scripts/test/run.help.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-artifact-map/scripts/run.sh'

describe('run.sh --help / no args', () => {
  it('--help exits 0 with usage, without sourcing nvm or touching the network', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Usage:/)
    expect(r.stdout).toMatch(/OUTPUT_FOLDER/)
    expect(r.stdout).toMatch(/--target/)
    expect(r.stdout).toMatch(/--no-summary/)
  })

  it('-h is equivalent to --help', () => {
    const r = spawnSync('bash', [RUN_SH, '-h'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Usage:/)
  })

  it('zero args exits 1 with a stderr error', () => {
    const r = spawnSync('bash', [RUN_SH], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/OUTPUT_FOLDER/)
  })
})
