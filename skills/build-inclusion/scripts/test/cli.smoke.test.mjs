// Subprocess smoke tests: the main guard fires and the real entry exits with
// the documented codes. None of these paths touches the network.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')
const PR = 'https://github.com/mstr-kiai/server/pull/15127'

function run(args, env = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bi-cli-'))
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: SCRIPTS_DIR,
    encoding: 'utf8',
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, QA_SKILLS_HOME: root, ...env },
    timeout: NODE_TIMEOUT_MS,
  })
}

describe('cli.mjs (subprocess smoke)', () => {
  it('prints usage and exits 1 without a verb', () => {
    const r = run([])
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: bash skills\/build-inclusion\/scripts\/run.sh/)
  })
  it('--help exits 0 with usage on stdout', () => {
    const r = run(['--help'])
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/find\s+--pr/)
    expect(r.stdout).toMatch(/check\s+--pr/)
  })
  it('exits 1 on an unknown verb', () => {
    expect(run(['sweep']).status).toBe(1)
  })
  it('exits 1 on a bad PR URL', () => {
    const r = run(['check', '--pr', 'https://x/y', '--env', 'T'])
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/not a GitHub PR URL/)
  })
  it('check exits 1 for an unconfigured env slot', () => {
    const r = run(['check', '--pr', PR, '--env', 'NOPE_SLOT'])
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/QA_ENV_NOPE_SLOT_KIND must be k3s or eks/)
  })
  it('upgrade without --allow-upgrade prints a redacted plan and exits 4', () => {
    const r = run(['upgrade', '--env', 'SMOKE', '--version', 'latest', '--branch', 'm2612'], {
      QA_ENV_SMOKE_KIND: 'k3s',
      QA_ENV_SMOKE_HOST: '10.0.0.9',
      QA_ENV_SMOKE_SSH_USER: 'admin',
      QA_ENV_SMOKE_SSH_PASS: 'smoke-secret',
      QA_ENV_SMOKE_ENV_MANAGE_URL: 'http://127.0.0.1:9',
    })
    expect(r.status).toBe(4)
    expect(r.stdout).toContain('plan: POST http://127.0.0.1:9/environment/version?')
    expect(r.stdout).toContain('env_pwd=***')
    expect(r.stdout).toContain('branch=m2612')
    expect(`${r.stdout}${r.stderr}`).not.toContain('smoke-secret')
  })
})
