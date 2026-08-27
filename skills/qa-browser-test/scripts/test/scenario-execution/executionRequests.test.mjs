import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { buildExecutionRequests } from '../../lib/scenario-execution/executionRequests.mjs'

const scenario = { id: 'scenario-01', title: 'Login', priority: 'P1', steps: [] }

const build = async (clearScreenshots) => {
  const root = await mkdtemp(join(tmpdir(), 'qbt-owner-'))
  const runDir = join(root, 'run')
  const sessionOwnerDir = join(root, 'checkout')
  return buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
    runDir, sessionOwnerDir, selected: [scenario], generationFor: () => 1,
    parallel: false, envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    clearScreenshots,
  })
}

describe('buildExecutionRequests screenshot staging cleanup', () => {
  it('is preparation-only: renders the exact owner route without destructive cleanup', async () => {
    const clearScreenshots = vi.fn(async () => ({ removed: 0, basenames: [] }))
    const { entries } = await build(clearScreenshots)
    expect(clearScreenshots).not.toHaveBeenCalled()
    expect(entries[0].prompt).toMatch(/\/checkout\/\.playwright-cli\/scenario-01\/001-login\.png/)
    expect(entries[0].sessionOwnerDir).toMatch(/\/checkout$/)
  })
})
