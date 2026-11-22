// fix.*: fix episodes of both origins (SPEC-verify-areview-cost §4.3, D7, D8): direct qa-wdio-fix-jobs
// runs and automation-review fix folders. `fixdirect.*` is retired; an automation-review fix that
// ended proposal-only is left out of fix.success and counted apart.
import { describe, expect, it } from 'vitest'
import { FIX_METRICS } from '../../lib/metrics/fix.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { breakdown } from '../../lib/metrics/compute.mjs'
import { allSources, fix } from './fixtures.mjs'

const ctx = { sources: allSources('github', 'qa-wdio-fix-jobs', 'areview-fix') }
const run = (id, rows, c = ctx) => FIX_METRICS[id](rows, c)
const direct = (tc, facts) => fix(tc, { origin: 'direct', ...facts }, { id: `fix:direct:${tc}` })
const areview = (tc, facts) => fix(tc, { origin: 'areview', ...facts }, { id: `fix:areview:${tc}`, source: { kind: 'areview-fix', ref: `automation-review/p/r/handoff/fix/${tc}` } })

const directEpisodes = [
  direct('A', { outcome: 'green', pr: 1 }),
  direct('B', { outcome: 'refailed', pr: 2 }),
  direct('C', { outcome: 'abandoned' }),
  direct('D', { outcome: 'pending-window', pr: 4 }),
  direct('E', { outcome: 'open' }),
  direct('F', { outcome: 'open', bounced: true }),
]
// Each automation-review ending, as settle leaves it.
const areviewEpisodes = [
  areview('G', { disposition: 'draft-pr', outcome: 'green', pr: 'o/r#7', step: 'merged' }),
  areview('H', { disposition: 'draft-pr', outcome: 'abandoned', pr: 'o/r#8' }),
  areview('I', { disposition: 'failed', outcome: 'abandoned' }),
  areview('J', { disposition: 'proposal-only', outcome: 'open' }),
  areview('K', { disposition: null, outcome: 'open' }),
]

describe('fix.* over both fix origins', () => {
  it('registers the fix family and no fixdirect id', () => {
    expect(Object.keys(FIX_METRICS).sort()).toEqual(['fix.false-fix', 'fix.precision', 'fix.success', 'fix.unauthorized'])
    expect(() => catalogEntry('fixdirect.success')).toThrow('UNKNOWN_METRIC')
  })
  it('direct-only k / n equal the retired fixdirect.* numbers', () => {
    expect(run('fix.success', directEpisodes)).toMatchObject({ k: 1, n: 3, pending: 2 })
    expect(run('fix.precision', directEpisodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
    expect(run('fix.false-fix', directEpisodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('fix.success counts both origins; draft-pr follows the PR, failed is a miss, proposal-only is left out and counted apart', () => {
    const result = run('fix.success', [...directEpisodes, ...areviewEpisodes], { ...ctx, includeUnits: true })
    expect(result).toMatchObject({ k: 2, n: 6, pending: 3, proposalOnly: 1 })
    expect(result.leftOut.map((u) => u.rowId)).toEqual(['fix:areview:J'])
    expect(result.leftOut[0].reason).toMatchObject({ code: 'PROPOSAL_ONLY' })
  })
  it('a proposal-only fix shows the owner reason on its left-out unit (D7)', () => {
    const answered = { ...areview('J', { disposition: 'proposal-only', outcome: 'open', proposalReasonGiven: true }),
      corrections: [{ field: 'facts.proposalReasonGiven', to: true, reason: 'plan needed a product decision', at: '2026-11-22T00:00:00Z' }] }
    const result = run('fix.success', [answered], { ...ctx, includeUnits: true })
    expect(result.leftOut[0].reason.text).toContain('plan needed a product decision')
  })
  it('the merged-fix metrics read merged areview fixes too', () => {
    expect(run('fix.precision', areviewEpisodes)).toMatchObject({ k: 1, n: 1 })
    expect(run('fix.false-fix', areviewEpisodes)).toMatchObject({ k: 0, n: 1 })
  })
  it('fix.unauthorized = PRs with ≥1 unapproved risky change ÷ PRs, both origins; an unknown approval is pending', () => {
    const rows = [
      direct('A', { pr: 1, risky: [{ flag: 'assertion-loosened', approved: true }] }),
      direct('B', { pr: 2, risky: [{ flag: 'timeout-increased', approved: false }, { flag: 'test-skipped', approved: true }] }),
      direct('C', { pr: 3, risky: [] }),
      direct('D', { pr: null, risky: [{ flag: 'test-skipped', approved: false }] }),
      direct('E', { pr: 5, risky: [{ flag: 'wait_or_sleep_added', approved: null }] }),
      areview('G', { pr: 'o/r#7', risky: [{ flag: 'test_skipped', approved: false }] }),
    ]
    expect(run('fix.unauthorized', rows)).toMatchObject({ k: 2, n: 4, pending: 1 })
  })
  // D7: a proposal-only fix produced no code; a PR it carries (e.g. a stored row joined by TC before
  // settle stopped that) is no evidence of a merged, false or unauthorized fix.
  it('proposal-only rows are left out of fix.precision, fix.false-fix and fix.unauthorized', () => {
    const risky = [{ flag: 'test_skipped', approved: false }]
    const proposals = [
      areview('P', { disposition: 'proposal-only', outcome: 'green', pr: 'o/r#9', step: 'merged', risky }),
      areview('Q', { disposition: 'proposal-only', outcome: 'refailed', pr: 'o/r#10', step: 'merged', risky }),
    ]
    expect(run('fix.precision', [...areviewEpisodes, ...proposals])).toMatchObject({ k: 1, n: 1 })
    expect(run('fix.false-fix', [...areviewEpisodes, ...proposals])).toMatchObject({ k: 0, n: 1 })
    expect(run('fix.unauthorized', proposals)).toMatchObject({ n: 0 })
  })
  it('breaks down by origin', () => {
    const groups = breakdown('fix.success', [...directEpisodes, ...areviewEpisodes], { dim: 'origin', receipts: [] })
    expect(groups.map((g) => g.key).sort()).toEqual(['areview', 'direct'])
    expect(catalogEntry('fix.success').dims).toContain('origin')
  })
  it('the retired Grok Fix Bot rows are never read', () => {
    const grok = fix('Z', { origin: 'grok', outcome: 'green', pr: 9 }, { id: 'fix:grok:Z' })
    expect(run('fix.success', [grok])).toMatchObject({ state: 'unavailable', n: 0 })
  })
  it('is an error until GitHub is collected, never 0; a fix source not collected makes it partial', () => {
    expect(run('fix.success', directEpisodes, { sources: allSources('qa-wdio-fix-jobs') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:github', value: null })
    expect(run('fix.success', directEpisodes, { sources: allSources('github', 'areview-fix') })).toMatchObject({ state: 'partial', reasons: ['OPTIONAL_SOURCE_NOT_COLLECTED:qa-wdio-fix-jobs'] })
  })
})
