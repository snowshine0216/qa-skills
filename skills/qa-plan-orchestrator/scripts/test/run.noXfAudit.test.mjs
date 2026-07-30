import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const repoRoot = resolve(import.meta.dirname, '../../../..')

describe('run.sh --no-xf-audit — AC-T-15, AC-ENV-3', () => {
  it('--help shows --no-xf-audit line in usage', () => {
    const r = spawnSync('bash', ['skills/qa-plan-orchestrator/scripts/run.sh', '--help'], { timeout: BASH_TIMEOUT_MS, cwd: repoRoot, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('--no-xf-audit')
    expect(r.stdout).toContain('One-shot opt-out')
  }, 65000)
})
