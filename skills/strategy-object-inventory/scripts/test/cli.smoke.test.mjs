import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: SCRIPTS_DIR, encoding: 'utf8',
    env: { ...process.env, STRATEGY_OBJECT_INVENTORY_BROWSER: '0', ...env },
  })
}

describe('cli.mjs scan (subprocess smoke)', () => {
  it('exits 3 with BROWSER_CAPTURE_UNAVAILABLE when the browser is unavailable', () => {
    const r = run(['scan', '--env-id', 'tec-l-1183620'])
    expect(r.status).toBe(3)
    expect(`${r.stderr}`).toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('prints usage and exits 2 on an unknown verb', () => {
    const r = run(['frobnicate'])
    expect(r.status).toBe(2)
    expect(`${r.stderr}`).toMatch(/usage/i)
  })
})
