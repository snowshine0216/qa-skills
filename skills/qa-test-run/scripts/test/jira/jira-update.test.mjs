import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const run = (...args) => spawnSync(process.execPath, ['scripts/jira-update.mjs', ...args], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

describe('jira-update.mjs (qa-test-run)', () => {
  it('without a verb prints usage and exits 2', () => {
    const r = run()
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/Usage/)
  })
  it('an unknown verb exits 2', () => {
    expect(run('finish', '/tmp/x').status).toBe(2)
  })
  it('a non-canonical run folder is refused before any Jira call', () => {
    const r = run('upload', '/tmp/not-a-run', '--dry-run')
    expect(r.status).toBe(2)
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'refused' })
  })
})
