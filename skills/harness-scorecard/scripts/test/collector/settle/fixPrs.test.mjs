import { describe, expect, it } from 'vitest'
import { matchFixPrs } from '../../../lib/collector/settle/fixPrs.mjs'
import { settle } from '../../../lib/collector/settle/index.mjs'

const WD = 'mstr-kiai/web-dossier'
const SPEC = 'tests/wdio/specs/sort.spec.js'
const fix = (tc, date, facts = {}) => ({ id: `fix:direct:${tc}:${date}`, lane: 'fix', date, facts: { origin: 'direct', tc, pr: null, prs: [], specPaths: [], outcome: 'open', ...facts } })
const pr = (n, createdAt, extra = {}) => ({
  repo: WD, number: n, state: 'OPEN', createdAt: `${createdAt}T08:00:00Z`, mergedAt: null, closedAt: null,
  headRefName: `fix/other-${n}`, keys: [], tcs: [], files: ['tests/wdio/specs/other.spec.js'], ...extra,
})
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))
const facts = (rows, tc, date) => rows.find((r) => r.id === `fix:direct:${tc}:${date}`).facts

describe('matchFixPrs (T13c, ADR 0044 amendment)', () => {
  it('plan-digest match: a PR whose ai-qa block carries the run\'s approved plan digest wins, before any fuzzy match', () => {
    const D = 'sha256:' + 'a'.repeat(64)
    const prs = prMap(pr(1, '2026-11-04', { files: [SPEC] }), pr(9, '2026-11-20', { planDigests: [D], state: 'MERGED', mergedAt: '2026-11-21T01:00:00Z' }))
    const out = matchFixPrs([fix('TC1', '2026-11-03', { specPaths: [SPEC], planDigests: [D] })], prs)
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: `${WD}#9`, prSource: 'github-match', prMatchedBy: 'plan-digest' })
  })

  it('a plan-digest match ignores the 30-day window (the digest is exact), but never claims a PR twice', () => {
    const D = 'sha256:' + 'b'.repeat(64)
    const prs = prMap(pr(9, '2026-12-30', { planDigests: [D] }))
    const out = matchFixPrs([fix('TC1', '2026-11-03', { planDigests: [D] }), fix('TC2', '2026-11-03', { planDigests: [D] })], prs)
    expect([facts(out, 'TC1', '2026-11-03').pr, facts(out, 'TC2', '2026-11-03').pr].filter(Boolean)).toHaveLength(1)
  })

  it('spec-file match: the earliest PR on or after the run that changes its spec file', () => {
    const prs = prMap(pr(1, '2026-11-01', { files: [SPEC] }), pr(2, '2026-11-05', { files: [SPEC] }), pr(3, '2026-11-04'))
    const out = matchFixPrs([fix('TC1', '2026-11-03', { specPaths: [SPEC] })], prs)
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: `${WD}#2`, prs: [`${WD}#2`], prSource: 'github-match', prMatchedBy: 'spec-files' })
  })

  it('the TC\'s own spec path (facts.specPath) also matches', () => {
    const out = matchFixPrs([fix('TC1', '2026-11-03', { specPath: SPEC })], prMap(pr(2, '2026-11-05', { files: [SPEC] })))
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: `${WD}#2`, prMatchedBy: 'spec-files' })
  })

  it('TC-id match: a PR whose title (tcs) or branch names the TC', () => {
    const prs = prMap(pr(4, '2026-11-06', { tcs: ['TC1'] }), pr(5, '2026-11-07', { headRefName: 'fix/TC2-sort' }))
    const out = matchFixPrs([fix('TC1', '2026-11-03'), fix('TC2', '2026-11-03')], prs)
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: `${WD}#4`, prSource: 'github-match', prMatchedBy: 'tc' })
    expect(facts(out, 'TC2', '2026-11-03')).toMatchObject({ pr: `${WD}#5`, prMatchedBy: 'tc' })
  })

  it('a branch naming a longer TC id does not match (TC12 is not TC1)', () => {
    const out = matchFixPrs([fix('TC1', '2026-11-03')], prMap(pr(5, '2026-11-07', { headRefName: 'fix/TC12-sort' })))
    expect(facts(out, 'TC1', '2026-11-03').pr).toBeNull()
  })

  it('a PR another fix row or an author run recorded is never claimed', () => {
    const prs = prMap(pr(6, '2026-11-05', { files: [SPEC] }), pr(7, '2026-11-06', { files: [SPEC] }), pr(8, '2026-11-07', { files: [SPEC] }))
    const author = { id: 'author-pr:x', lane: 'author-pr', date: '2026-11-01', facts: { key: 'BCIN-1', repo: WD, prNumber: 6 } }
    const other = fix('TC9', '2026-11-01', { pr: `${WD}#7`, prs: [`${WD}#7`] })
    const out = matchFixPrs([author, other, fix('TC1', '2026-11-03', { specPaths: [SPEC] })], prs)
    expect(facts(out, 'TC1', '2026-11-03').pr).toBe(`${WD}#8`)
  })

  it('each PR is claimed once, latest run first', () => {
    const prs = prMap(pr(10, '2026-11-05', { files: [SPEC] }), pr(11, '2026-11-08', { files: [SPEC] }))
    const out = matchFixPrs([fix('TC1', '2026-11-02', { specPaths: [SPEC] }), fix('TC2', '2026-11-04', { specPaths: [SPEC] })], prs)
    expect(facts(out, 'TC2', '2026-11-04').pr).toBe(`${WD}#10`)
    expect(facts(out, 'TC1', '2026-11-02').pr).toBe(`${WD}#11`)
  })

  it('a recorded PR wins: the row keeps it, marked recorded, and nothing is searched', () => {
    const prs = prMap(pr(12, '2026-11-04', { files: [SPEC] }), pr(13, '2026-11-09'))
    const out = matchFixPrs([fix('TC1', '2026-11-03', { pr: `${WD}#13`, prs: [`${WD}#13`], specPaths: [SPEC] })], prs)
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: `${WD}#13`, prs: [`${WD}#13`], prSource: 'recorded' })
    expect(facts(out, 'TC1', '2026-11-03').prMatchedBy).toBeUndefined()
  })

  it('unread PR files leave the row without a PR (never guess); so do PRs before the run or in another repo', () => {
    const prs = prMap(pr(14, '2026-11-05', { files: null }), pr(15, '2026-11-01', { files: [SPEC] }), pr(16, '2026-11-05', { repo: 'org/other', files: [SPEC] }))
    const out = matchFixPrs([fix('TC1', '2026-11-03', { specPaths: [SPEC] })], prs)
    expect(facts(out, 'TC1', '2026-11-03')).toMatchObject({ pr: null, prs: [] })
    expect(facts(out, 'TC1', '2026-11-03').prSource).toBeUndefined()
  })

  it('a PR opened more than 30 days after the run is not its fix', () => {
    const out = matchFixPrs([fix('TC1', '2026-10-01', { specPaths: [SPEC] })], prMap(pr(17, '2026-11-05', { files: [SPEC] })))
    expect(facts(out, 'TC1', '2026-10-01').pr).toBeNull()
  })

  it('leaves other rows and fix rows of other origins untouched', () => {
    const areview = { id: 'fix:areview:x', lane: 'fix', date: '2026-11-03', facts: { origin: 'areview', tc: 'TC1', pr: null, prs: [] } }
    const run = { id: 'run:x', lane: 'run-finding', date: '2026-11-03', facts: {} }
    const out = matchFixPrs([areview, run], prMap(pr(18, '2026-11-05', { tcs: ['TC1'] })))
    expect(out).toEqual([areview, run])
  })

  it('a fix row of any origin with its own PR is marked recorded (an automation-review draft PR is that fix\'s)', () => {
    const areview = { id: 'fix:areview:y', lane: 'fix', date: '2026-11-03', facts: { origin: 'areview', tc: 'TC1', pr: `${WD}#19`, prs: [`${WD}#19`] } }
    expect(matchFixPrs([areview], prMap(pr(19, '2026-11-04')))[0].facts).toMatchObject({ pr: `${WD}#19`, prSource: 'recorded' })
  })
})

describe('settle: the matched PR settles the outcome', () => {
  it('a direct fix with no pr-link takes its GitHub PR before outcomes settle', () => {
    const merged = pr(20, '2026-10-02', { state: 'MERGED', mergedAt: '2026-10-03T00:00:00Z', closedAt: '2026-10-03T00:00:00Z', files: [SPEC], reverted: false })
    const task = { ...fix('TC1', '2026-10-01', { origin: 'fixjobs', specPaths: [SPEC] }), id: 'fix:fixjobs:TC1:2026-10-01', source: { kind: 'fixjobs-run', ref: 'r', hash: null, readAt: 'x' } }
    const out = settle({ rows: [task], prs: [merged], asOf: '2026-11-30' })
    expect(out.find((r) => r.lane === 'fix').facts).toMatchObject({ pr: `${WD}#20`, prSource: 'github-match', outcome: 'green', step: 'merged' })
  })

  it('an automation-review fix\'s own draft PR is never taken by an author run\'s search', () => {
    const draft = pr(21, '2026-11-05', { keys: ['BCIN-9'], tcs: ['TC1'] })
    const areview = {
      id: 'fix:areview:TC1:2026-11-04', lane: 'fix', date: '2026-11-04', project: null, view: null, job: null, model: null,
      source: { kind: 'areview-fix', ref: 'automation-review/p/f/handoff/fix/s', hash: null, readAt: 'x' },
      facts: { origin: 'areview', tc: 'TC1', disposition: 'draft-pr', pr: `${WD}#21`, prs: [`${WD}#21`], outcome: 'open' },
    }
    const author = {
      id: 'author-pr:BCIN-9:r1', lane: 'author-pr', date: '2026-11-04', project: 'BCIN', view: null, job: null, model: null,
      source: { kind: 'author-run', ref: 't', hash: null, readAt: 'x' },
      facts: { key: 'BCIN-9', runId: 'r1', repo: WD, pr: null, prNumber: null, authorStage: 'completed', specPaths: [], contract: [] },
    }
    const out = settle({ rows: [areview, author], prs: [draft], asOf: '2026-11-10' })
    expect(out.filter((r) => r.lane === 'author-pr').map((r) => r.id)).toEqual(['author-pr:BCIN-9:r1'])
  })
})
