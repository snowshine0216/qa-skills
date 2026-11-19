// qa-wdio-author metrics: PRs are the units; a run with no PR is left out with its reason; every
// unit says why (SPEC-unit-details §2.5). Pure.
import { describe, expect, it } from 'vitest'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('qa-wdio-author', 'github'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'author-run', ref: 'qa-wdio-author/x/task.json', hash: null, readAt: '2026-11-18T00:00:00Z' }
const author = (id, facts, date = '2026-11-14') => ({
  id: `author-pr:${id}`, lane: 'author-pr', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: { key: 'BCIN-1140', runId: 'r1', repo: 'org/repo', pr: null, prNumber: null, prStatus: 'pending', runStatus: 'blocked', merged: null, firstCiGreen: null, contractApproved: false, contract: [], ...facts },
  corrections: [], verdictOverride: null,
})
const rows = [
  author('org/repo#25557', { runId: 'r2', pr: 25557, prNumber: 25557, prStatus: 'completed', runStatus: 'failed', merged: true, mergedAt: '2026-11-16', firstCiGreen: false, prJoinedBy: 'run' }),
  author('org/repo#25357', { key: 'BCIN-9416', runId: 'r9', pr: 25357, runStatus: 'failed', merged: true, mergedAt: '2026-10-30', firstCiGreen: true, prJoinedBy: 'spec-files' }, '2026-10-28'),
  author('org/repo#25444', { key: 'BCIN-10482', runId: null, pr: 25444, prNumber: 25444, runStatus: null, prStatus: null, merged: true, mergedAt: '2026-11-09', firstCiGreen: true, prJoinedBy: 'feature-key', noRun: true }, '2026-11-07'),
  author('org/repo#3', { key: 'BCIN-7', runId: 'r7', pr: 3, prNumber: 3, merged: null, prJoinedBy: 'key' }),
  author('org/repo#4', { key: 'BCIN-8', runId: 'r8', pr: 4, prNumber: 4, merged: false, prJoinedBy: 'branch' }),
  author('org/repo#5', { key: 'BCIN-6', runId: 'r6', pr: 'org/repo#5', prNumber: 5, merged: null }),
  author('BCIN-1140:r0', { runId: 'r0', runStatus: 'in_progress' }),
  author('BCED-7586:r5', { key: 'BCED-7586', runId: 'r5', runStatus: 'blocked' }),
  author('BCIN-10482:r4', { key: 'BCIN-10482', runId: 'r4', runStatus: 'blocked' }, '2026-11-01'),
]
const result = (metric) => SKILL_METRICS[metric](rows, ctx)
const reasons = (list) => Object.fromEntries(list.map((u) => [u.rowId.slice('author-pr:'.length), u.reason?.text ?? null]))

describe('author.merged', () => {
  it('counts PRs only: merged, closed without merging, still open', () => {
    const r = result('author.merged')
    expect([r.k, r.n, r.pending]).toEqual([3, 4, 2])
    expect(reasons(r.units)).toEqual({
      'org/repo#25557': 'merged on 2026-11-16',
      'org/repo#25357': 'merged on 2026-10-30 · joined by the run’s spec files (the run did not record the PR)',
      'org/repo#25444': 'merged on 2026-11-09 · no qa-wdio-author run found: the first PR naming BCIN-10482',
      'org/repo#3': 'open: not merged yet · joined by the feature key in its title, body or branch (the run did not record the PR)',
      'org/repo#4': 'closed without merging · joined by the feature key in its branch name (the run did not record the PR)',
      'org/repo#5': 'open: not merged yet, or not in the GitHub read',
    })
  })
  it('leaves out a run with no PR, saying whether a PR of its feature superseded it', () => {
    expect(reasons(result('author.merged').leftOut)).toEqual({
      'BCIN-1140:r0': 'superseded: org/repo#25557 of BCIN-1140 (run r2)',
      'BCED-7586:r5': 'no PR opened (run blocked)',
      'BCIN-10482:r4': 'superseded: org/repo#25444 of BCIN-10482',
    })
  })
})

describe('author.contract-coverage', () => {
  const contractRows = [
    author('org/repo#25357', { key: 'BCIN-9416', pr: 25357, merged: true, contract: [
      { tc: 'BCIN-9416_01', purpose: 'Filter transition', specPath: 'tests/b.spec.js', covered: true, coveredBy: 'org/repo#25357' },
      { tc: 'BCIN-9416_02', purpose: 'Prompt answer', specPath: 'tests/c.spec.js', covered: false, coveredBy: null },
      { tc: 'BCIN-9416_03', purpose: null, specPath: null, covered: false, coveredBy: null },
    ] }),
    author('BCIN-9416:r0', { key: 'BCIN-9416', runId: 'r0', contract: [{ tc: 'BCIN-9416_01', purpose: 'old', specPath: 'tests/b.spec.js', covered: true, coveredBy: 'org/repo#25357' }] }, '2026-10-01'),
  ]
  it('one unit per contract TC (the latest run’s, once per TC), carrying the TC, its purpose and spec path, and why', () => {
    const units = SKILL_METRICS['author.contract-coverage'](contractRows, ctx).units
    expect(units.map((u) => [u.detail, u.hit, u.reason.text])).toEqual([
      [{ tc: 'BCIN-9416_01', purpose: 'Filter transition', specPath: 'tests/b.spec.js' }, true, 'org/repo#25357 changed tests/b.spec.js'],
      [{ tc: 'BCIN-9416_02', purpose: 'Prompt answer', specPath: 'tests/c.spec.js' }, false, 'no merged PR of BCIN-9416 changed tests/c.spec.js'],
      [{ tc: 'BCIN-9416_03', purpose: null, specPath: null }, false, 'the contract gives no spec file for this TC'],
    ])
  })
})

describe('author.contract-coverage: unread files, same-day runs (test review 2026-11-18)', () => {
  const tc = (id, purpose, extra = {}) => ({ tc: id, purpose, specPath: 'tests/b.spec.js', covered: false, coveredBy: null, ...extra })
  it('a TC whose PR files could not be read is pending and says so', () => {
    const rows = [author('org/repo#9', { key: 'BCIN-9', pr: 9, merged: true, contract: [tc('BCIN-9_01', 'p', { covered: null, unreadFiles: ['org/repo#9'] })] })]
    const r = SKILL_METRICS['author.contract-coverage'](rows, ctx)
    expect([r.k, r.n, r.pending]).toEqual([0, 0, 1])
    expect(r.units[0].reason.text).toBe('the changed files of org/repo#9 could not be read, so tests/b.spec.js is not known yet')
  })
  it('on the same day, the later run’s contract wins, PR row or not', () => {
    const rows = [
      author('org/repo#9', { key: 'BCIN-9', runId: '20261101T010000Z-a', pr: 9, merged: true, contract: [tc('BCIN-9_01', 'earlier run')] }, '2026-11-01'),
      author('BCIN-9:20261101T090000Z-b', { key: 'BCIN-9', runId: '20261101T090000Z-b', contract: [tc('BCIN-9_01', 'later run')] }, '2026-11-01'),
    ]
    expect(SKILL_METRICS['author.contract-coverage'](rows, ctx).units.map((u) => u.detail.purpose)).toEqual(['later run'])
  })
})

describe('author.merged: superseded only by a PR opened on or after the run', () => {
  it('a PR of the feature from before the run leaves it "no PR opened"; of several later PRs the earliest is named', () => {
    const run = author('BCIN-9:r1', { key: 'BCIN-9', runId: 'r1' }, '2026-11-10')
    const prRow = (n, date) => author(`org/repo#${n}`, { key: 'BCIN-9', runId: null, pr: n, merged: true, noRun: true }, date)
    const reasonOf = (rows) => SKILL_METRICS['author.merged'](rows, ctx).leftOut.map((u) => u.reason.text)
    expect(reasonOf([run, prRow(1, '2026-11-01')])).toEqual(['no PR opened (run blocked)'])
    expect(reasonOf([run, prRow(1, '2026-11-01'), prRow(3, '2026-11-15'), prRow(2, '2026-11-12')])).toEqual(['superseded: org/repo#2 of BCIN-9'])
  })
})

describe('author.merged: a no-run PR on a feature that has runs (code review 2026-11-18)', () => {
  it('says no run recorded it, rather than that no run was found', () => {
    const rows = [author('org/repo#25162', { key: 'BCED-7586', runId: null, pr: 25162, merged: true, mergedAt: '2026-10-17', prJoinedBy: 'feature-key', noRun: true, featureHasRuns: true })]
    expect(SKILL_METRICS['author.merged'](rows, ctx).units[0].reason.text)
      .toBe('merged on 2026-10-17 · not recorded by any qa-wdio-author run of BCED-7586: the first PR naming it')
  })
})

describe('author.first-ci-green', () => {
  it('says how the first CI run went, merged PRs only', () => {
    expect(reasons(result('author.first-ci-green').units)).toEqual({
      'org/repo#25557': 'first CI run red (checks on the oldest commit that has any)',
      'org/repo#25357': 'first CI run green (checks on the oldest commit that has any)',
      'org/repo#25444': 'first CI run green (checks on the oldest commit that has any)',
    })
  })
})
