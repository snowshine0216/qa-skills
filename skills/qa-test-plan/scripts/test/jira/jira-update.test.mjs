import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'approved-plan')
const run = (...args) => spawnSync(process.execPath, ['scripts/jira-update.mjs', ...args], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

const approvedDir = () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'cli-')), 'DEMO-1086')
  cpSync(FIXTURE, dir, { recursive: true })
  return dir
}

describe('jira-update.mjs (qa-test-plan)', () => {
  it('without arguments prints usage and exits 2', () => {
    const r = run()
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/Usage/)
  })
  it('--dry-run on an approved plan prints the planned upload as JSON and exits 0', () => {
    const r = run(approvedDir(), '--event', 'approved', '--dry-run')
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'dry-run', key: 'DEMO-1086', event: 'approved' })
  })
  it('a closed gate exits 2 with the reason', () => {
    const dir = approvedDir()
    writeFileSync(join(dir, 'briefing.md'), '# brief')
    const r = run(dir, '--event', 'frozen', '--dry-run')
    expect(r.status).toBe(2)
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'refused' })
  })
})
