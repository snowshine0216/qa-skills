import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createDashboardRoots, knowledgeDisplayRoot } from '../lib/dashboardRoots.mjs'
import { buildSummary } from '../lib/viewModels.mjs'

describe('dashboard root authority', () => {
  it('keeps executable code separate from main-owned data and output', () => {
    const roots = createDashboardRoots({ codeRoot: '/repo/worktrees/codex-task', mainRoot: '/repo/main' })
    expect(roots).toEqual({
      codeRoot: '/repo/worktrees/codex-task',
      mainRoot: '/repo/main',
      configRoot: '/repo/main/skills/strategy-knowledge/config',
      knowledgeRoot: '/repo/main/knowledge',
      displayKnowledgeRoot: 'knowledge/',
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

  it.each([
    ['/repo/main', '/repo/main/knowledge', 'knowledge/'],
    ['/repo/main', '/repo/main/..knowledge', '..knowledge/'],
    ['/repo/main', '/repo/main', './'],
    ['/repo/main', '/repo/main/missing-knowledge', 'missing-knowledge/'],
  ])('renders a portable confined display root for arbitrary paths', (mainRoot, knowledgeRoot, expected) => {
    expect(knowledgeDisplayRoot(mainRoot, knowledgeRoot)).toBe(expected)
  })

  it('fails closed when a lexical knowledge root escapes the repository', () => {
    expect(() => knowledgeDisplayRoot('/repo/main', '/repo/elsewhere/knowledge')).toThrow('ROOT_OUTSIDE_REPOSITORY')
  })

  it('accepts a missing child of a real temporary main root when macOS canonicalizes its parent', () => {
    const mainRoot = mkdtempSync(join(tmpdir(), 'dashboard-roots-missing-'))
    try {
      const missingKnowledge = join(mainRoot, 'knowledge')
      expect(knowledgeDisplayRoot(mainRoot, missingKnowledge)).toBe('knowledge/')
    } finally { rmSync(mainRoot, { recursive: true, force: true }) }
  })

  it('fails closed when a knowledge symlink escapes the repository', () => {
    const root = mkdtempSync(join(tmpdir(), 'dashboard-roots-'))
    const mainRoot = join(root, 'main')
    const outsideRoot = join(root, 'outside')
    mkdirSync(mainRoot)
    mkdirSync(outsideRoot)
    symlinkSync(outsideRoot, join(mainRoot, 'knowledge'))

    expect(() => knowledgeDisplayRoot(realpathSync(mainRoot), join(mainRoot, 'knowledge'))).toThrow('ROOT_OUTSIDE_REPOSITORY')
  })

  it('keeps absolute knowledge provenance while exposing only the display label to Inventory', () => {
    const roots = createDashboardRoots({ codeRoot: '/repo/code', mainRoot: '/repo/main' })
    const summary = buildSummary({ releases: [], artifacts: [], evalInventory: { runs: [], state: 'not-run', diagnostics: [] }, feedback: [], syncRuns: [], roots })

    expect(summary.roots).toMatchObject({ knowledge_root: '/repo/main/knowledge', knowledge_display_root: 'knowledge/' })
  })
})
