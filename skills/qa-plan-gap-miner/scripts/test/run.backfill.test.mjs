// skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'
let tmp

beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'gap-miner-bf-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const env = (extra = {}) => ({
  ...process.env,
  GAP_MINER_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  SPAWN_BRIDGE: 'orchestrator',
  ...extra,
})

const seedKey = (key) => {
  const planDir = join(tmp, 'output/qa-plan-orchestrator', key)
  const defectsDir = join(tmp, 'output/defects-analysis', key)
  mkdirSync(planDir, { recursive: true })
  mkdirSync(defectsDir, { recursive: true })
  writeFileSync(join(planDir, 'qa_plan_final.md'), 'plan')
  writeFileSync(join(defectsDir, `${key}_REPORT_FINAL.md`), 'defects')
}

describe('run.sh --backfill (AC-CLI-5..7, AC-CLI-9)', () => {
  it('--backfill with no value exits 1', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill requires a file path/)
  }, 65000)

  it('non-existent file exits 1', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill', '/no/such/file'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill file not found/)
  }, 65000)

  it('comments-only file exits 1', () => {
    const f = join(tmp, 'empty.txt')
    writeFileSync(f, '# only comments\n\n# more\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/zero issue keys/)
  }, 65000)

  it('three-key file runs sequentially; each run.json has a started_at and they are monotonic', () => {
    ['X-1', 'X-2', 'X-3'].forEach(seedKey)
    const f = join(tmp, 'keys.txt')
    writeFileSync(f, '# header\nX-1\nX-2\nX-3\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Each per-key Phase 1 emits SPAWN_MANIFEST then proceeds (Phase 2 absent on first pass)
    expect(r.status).toBe(0)
    const starts = ['X-1', 'X-2', 'X-3'].map(k => {
      const p = join(tmp, 'output/qa-plan-gap-miner', k, 'run.json')
      expect(existsSync(p)).toBe(true)
      return JSON.parse(readFileSync(p, 'utf8')).started_at
    })
    expect(starts[0] <= starts[1] && starts[1] <= starts[2]).toBe(true)
  })

  it('--backfill <file> <KEY> (mixed positional) exits 1', () => {
    const f = join(tmp, 'k.txt')
    writeFileSync(f, 'X-1\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f, 'X-1'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill cannot be combined with a positional issue key/)
  }, 65000)

  it('--backfill <file> --resume exits 1', () => {
    const f = join(tmp, 'k.txt')
    writeFileSync(f, 'X-1\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f, '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--resume is per-feature and cannot be combined with --backfill/)
  }, 65000)

  it('AC-G-3: --backfill --resume (no file path) exits 1 with --backfill requires a file path (flag-stealing guard, ADR-0005-aligned)', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: BASH_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill requires a file path/)
  }, 65000)
})
