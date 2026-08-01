import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import {
  defaultRun, stampRunStartProvenance, stampRunFinalizeProvenance,
} from '../../lib/run-context/runIdentity.mjs'

const dirs = []
const originalRepoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
const repoRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'qbt-provenance-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'VERSION'), '9.8.7\n')
  return dir
}

afterEach(() => {
  if (originalRepoRoot === undefined) delete process.env.QA_STRATEGY_TEST_REPO_ROOT
  else process.env.QA_STRATEGY_TEST_REPO_ROOT = originalRepoRoot
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('browser-test run provenance', () => {
  it('stamps version, git and safe flag names at the real run start', () => {
    const run = defaultRun('BCIN-1')
    const stamped = stampRunStartProvenance(run, {
      mainRoot: repoRoot(), argv: ['--qa-plan', '/secret/customer-plan.md', '--scenario', 'priority:P0'],
    })

    expect(stamped).not.toBe(run)
    expect(stamped.version_at_start).toBe('9.8.7')
    expect(stamped.git_sha).toBeNull()
    expect(stamped.flags).toEqual(['--qa-plan', '--scenario'])
    expect(JSON.stringify(stamped)).not.toContain('/secret/customer-plan.md')
    expect(JSON.stringify(stamped)).not.toContain('priority:P0')
  })

  it('does not restamp start provenance on resume', () => {
    const run = { ...defaultRun('BCIN-1'), version_at_start: '1.0.0', flags: ['--old'] }
    expect(stampRunStartProvenance(run, {
      mainRoot: repoRoot(), argv: ['--scenario', 'priority:P0'],
    })).toBe(run)
  })

  it('stamps finalize provenance immutably', () => {
    const run = { ...defaultRun('BCIN-1'), version_at_start: '9.8.7' }
    const stamped = stampRunFinalizeProvenance(run, { mainRoot: repoRoot() })

    expect(stamped).not.toBe(run)
    expect(stamped.version_at_finalize).toBe('9.8.7')
    expect(stamped.version_drifted).toBe(false)
  })

  it('reads git provenance from the executing worktree by default', () => {
    delete process.env.QA_STRATEGY_TEST_REPO_ROOT
    const expectedSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: process.cwd(), encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
    }).trim()

    expect(stampRunStartProvenance(defaultRun('BCIN-1')).git_sha).toBe(expectedSha)
  })
})
