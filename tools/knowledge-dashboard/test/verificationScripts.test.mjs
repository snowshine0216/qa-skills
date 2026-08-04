import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { probeMainEvaluationState } from './verifyRealMainEvalState.mjs'
import { verifyRootBoundary } from './assertNoProductionWorktreeOutputAccess.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-verification-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('stage-one verification helpers', () => {
  it('distinguishes a genuinely absent evaluation root from an empty one', async () => {
    const mainRoot = freshRoot()
    await expect(probeMainEvaluationState({ mainRoot })).resolves.toMatchObject({ state: 'absent', entry_count: 0 })
    mkdirSync(join(mainRoot, 'output', 'knowledge-corpus'), { recursive: true })
    await expect(probeMainEvaluationState({ mainRoot })).resolves.toMatchObject({ state: 'empty', entry_count: 0 })
  })

  it('proves all mutable dashboard roots are main-output-owned when code runs elsewhere', () => {
    const mainRoot = freshRoot()
    const codeRoot = freshRoot()
    expect(verifyRootBoundary({ mainRoot, codeRoot })).toMatchObject({
      valid: true,
      linked_worktree: true,
      forbidden_worktree_output_paths: [],
    })
  })
})
