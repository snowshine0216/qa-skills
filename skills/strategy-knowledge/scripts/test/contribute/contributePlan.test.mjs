import { describe, it, expect } from 'vitest'
import { parsePorcelain, branchName, planContribution, prBody } from '../../lib/contribute/contributePlan.mjs'

const clean = () => false
const flagged = (bad) => (path) => path === bad

describe('parsePorcelain (-z output)', () => {
  const z = (...entries) => entries.join('\0') + '\0'

  it('reads added, modified, untracked and deleted knowledge paths', () => {
    expect(parsePorcelain(z(' M knowledge/domain/a.md', '?? knowledge/operational/b.md', ' D knowledge/domain/old.md'))).toEqual([
      { path: 'knowledge/domain/a.md', deleted: false },
      { path: 'knowledge/operational/b.md', deleted: false },
      { path: 'knowledge/domain/old.md', deleted: true },
    ])
  })

  it('keeps non-ASCII and spaced names verbatim (no quoting in -z mode)', () => {
    expect(parsePorcelain(z('?? knowledge/domain/中文 笔记.md'))).toEqual([{ path: 'knowledge/domain/中文 笔记.md', deleted: false }])
  })

  it('takes the new side of a rename and deletes the old side', () => {
    expect(parsePorcelain(z('R  knowledge/b.md', 'knowledge/a.md'))).toEqual([
      { path: 'knowledge/b.md', deleted: false },
      { path: 'knowledge/a.md', deleted: true },
    ])
  })

  it('keeps only paths under knowledge/', () => {
    expect(parsePorcelain(z(' M README.md', '?? knowledgebase/x.md'))).toEqual([])
  })

  it('returns [] for empty output', () => {
    expect(parsePorcelain('')).toEqual([])
  })
})

describe('branchName', () => {
  it('builds knowledge/<user>-<yyyymmdd-hhmm> with a slugged user', () => {
    expect(branchName('Xu Yin', new Date(Date.UTC(2026, 11, 1, 9, 5)))).toBe('knowledge/xu-yin-20261201-0905')
  })
})

describe('planContribution', () => {
  const files = [{ path: 'knowledge/domain/a.md', deleted: false }, { path: 'knowledge/domain/old.md', deleted: true }]

  it('is a no-op when there is nothing to contribute', () => {
    expect(planContribution({ files: [], hasSecret: clean, reviewers: ['o'] })).toEqual({ kind: 'nothing' })
  })

  it('refuses when any non-deleted file holds a secret, naming every flagged file', () => {
    const plan = planContribution({ files, hasSecret: flagged('knowledge/domain/a.md'), reviewers: ['o'] })
    expect(plan).toEqual({ kind: 'refused', flagged: ['knowledge/domain/a.md'] })
  })

  it('does not scan deleted files', () => {
    const plan = planContribution({ files, hasSecret: flagged('knowledge/domain/old.md'), reviewers: ['o'] })
    expect(plan.kind).toBe('ready')
  })

  it('refuses when no reviewer is configured', () => {
    expect(planContribution({ files, hasSecret: clean, reviewers: [] })).toEqual({ kind: 'no-reviewer' })
  })

  it('returns the ready plan with copy/delete lists and reviewers', () => {
    expect(planContribution({ files, hasSecret: clean, reviewers: ['xuyin_mstr'] })).toEqual({
      kind: 'ready',
      copy: ['knowledge/domain/a.md'],
      remove: ['knowledge/domain/old.md'],
      reviewers: ['xuyin_mstr'],
    })
  })
})

describe('prBody', () => {
  it('lists every file and says review + promote stay human', () => {
    const body = prBody({ copy: ['knowledge/domain/a.md'], remove: ['knowledge/domain/old.md'] }, 'Xu Yin')
    expect(body).toContain('`knowledge/domain/a.md`')
    expect(body).toContain('removed: `knowledge/domain/old.md`')
    expect(body).toMatch(/promote/)
    expect(body).toContain('Xu Yin')
  })
})
