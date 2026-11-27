// The chooser over all 56 real ledger rows of the five skills: per-skill sums of chosen ledger usd
// (attempts + shared units) equal the design's expected numbers (design-backfill.md, 2026-11-27).
import { describe, expect, it } from 'vitest'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { LEDGER_ROWS, stampsOf } from './fixtures/ledgerFixture.mjs'

const add = (sums, skill, usd) => (usd === null ? sums : { ...sums, [skill]: (sums[skill] ?? 0) + usd })

const skillSums = ({ runs, shared }) => {
  const fromRuns = runs.reduce((sums, run) => run.attempts.reduce((acc, a) => add(acc, run.skill, a.usd), sums), {})
  return shared.reduce((sums, unit) => add(sums, unit.skill, unit.usd), fromRuns)
}

const kindSum = (excluded, kind) => excluded.filter((e) => e.kind === kind).reduce((a, e) => a + e.usd, 0)

describe('chooseCosts over the real ledger rows', () => {
  const result = chooseCosts({ runs: groupRuns(stampsOf(LEDGER_ROWS)), usage: indexUsageRows(LEDGER_ROWS), transcripts: new Set() })
  const sums = skillSums(result)

  it('holds all 56 rows', () => {
    expect([LEDGER_ROWS.filter((r) => r.lane === 'session-usage').length, LEDGER_ROWS.filter((r) => r.lane === 'run-cost').length]).toEqual([25, 31])
  })

  it.each([
    ['qa-test-plan', 35.4192], ['qa-test-run', 370.2254], ['qa-wdio-author', 131.2089],
    ['qa-wdio-fix-jobs', 84.3786], ['defect-verify', 52.5570],
  ])('%s sums to %s', (skill, expected) => {
    expect(sums[skill]).toBeCloseTo(expected, 4)
  })

  it('excludes only the rest of each session (no cross-skill today)', () => {
    expect(kindSum(result.excluded, 'rest-of-session')).toBeCloseTo(14.5686 + 34.7870 + 14.7083, 4)
    expect(kindSum(result.excluded, 'cross-skill')).toBe(0)
  })

  it('makes 3 defect-verify, 1 fix-jobs and 1 author shared units, plus the Codex fix-jobs unavailable unit', () => {
    expect(result.shared.map((u) => [u.skill, u.usd === null ? 'unavailable' : u.part]).sort()).toEqual([
      ['defect-verify', expect.any(String)], ['defect-verify', expect.any(String)], ['defect-verify', expect.any(String)],
      ['qa-wdio-author', 'session'], ['qa-wdio-fix-jobs', expect.any(String)], ['qa-wdio-fix-jobs', 'unavailable'],
    ])
    expect(result.problems).toEqual([])
  })
})
