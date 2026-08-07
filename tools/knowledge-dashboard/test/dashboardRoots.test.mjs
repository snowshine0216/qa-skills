import { describe, expect, it } from 'vitest'
import { createDashboardRoots } from '../lib/dashboardRoots.mjs'

describe('dashboard root authority', () => {
  it('keeps executable code separate from main-owned data and output', () => {
    const roots = createDashboardRoots({ codeRoot: '/repo/worktrees/codex-task', mainRoot: '/repo/main' })
    expect(roots).toEqual({
      codeRoot: '/repo/worktrees/codex-task',
      mainRoot: '/repo/main',
      configRoot: '/repo/main/skills/strategy-knowledge/config',
      knowledgeRoot: '/repo/main/knowledge',
      outputRoot: '/repo/main/output',
      syncRoot: '/repo/main/output/strategy-knowledge/confluence-sync',
      evaluationRoot: '/repo/main/output/knowledge-corpus',
      stateRoot: '/repo/main/output/knowledge-dashboard',
      reviewStateRoot: '/repo/main/output/knowledge-dashboard/review-state',
      verificationRoot: '/repo/main/output/verification/knowledge-dashboard-evaluation-workflow',
    })
    expect(Object.isFrozen(roots)).toBe(true)
  })

  it.each([
    { codeRoot: 'relative-code', mainRoot: '/repo/main' },
    { codeRoot: '/repo/worktree', mainRoot: 'relative-main' },
  ])('rejects non-absolute roots: %j', input => {
    expect(() => createDashboardRoots(input)).toThrow(/absolute/i)
  })
})
