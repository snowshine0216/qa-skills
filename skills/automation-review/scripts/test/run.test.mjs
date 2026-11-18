import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUN_SH = join(SCRIPTS, 'run.sh')

const sh = (args, env = {}) =>
  spawnSync('bash', [RUN_SH, ...args], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, ...env } })
const node = (args, env = {}) =>
  spawnSync(process.execPath, [join(SCRIPTS, 'run.mjs'), ...args], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, ...env } })

const jsonLine = (stdout) => JSON.parse(stdout.trim().split('\n')[0])

describe('run.sh smoke', () => {
  it('--help exits 0 and prints usage', () => {
    const out = sh(['--help'])
    expect(out.status).toBe(0)
    expect(out.stdout).toMatch(/run --profile/)
  })

  it('run with an unknown profile exits 1 with one JSON line and writes nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'ar-smoke-'))
    const out = sh(['run', '--profile', 'no-such-profile'], { QA_SKILLS_MAIN_ROOT: root })
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 1, error: 'UNKNOWN_PROFILE' })
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  })

  it('run --dry-run with a bad date exits 1 before any I/O', () => {
    const out = sh(['run', '--profile', 'reporteditor', '--dry-run', '--date', '2026-02-30'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ error: 'USAGE' })
  })
})

describe('run.mjs main guard', () => {
  it('an unknown command exits 1 with the usage', () => {
    const out = node(['bogus'])
    expect(out.status).toBe(1)
    expect(jsonLine(out.stdout)).toMatchObject({ apiVersion: 'automation-review/v1', error: 'UNKNOWN_COMMAND' })
  })

  it('--help exits 0', () => {
    const out = node(['--help'])
    expect(out.status).toBe(0)
    expect(jsonLine(out.stdout).usage).toMatch(/run --profile/)
  })
})
