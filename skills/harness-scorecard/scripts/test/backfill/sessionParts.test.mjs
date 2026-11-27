import { describe, expect, it } from 'vitest'
import { sessionPartsOf, tokenSum } from '../../lib/backfill/sessionParts.mjs'
import { rowsOfSessions } from './fixtures/ledgerFixture.mjs'

const summaryOf = (n, runDir) => rowsOfSessions(n).find((r) => r.lane === 'run-cost' && r.facts.runDir === runDir).facts.session

describe('sessionPartsOf (real run-cost summaries)', () => {
  it('splits by run (a measured 0 stays 0), shared groups, and the rest of the session', () => {
    const parts = sessionPartsOf(summaryOf(23, 'qa-wdio-fix-jobs/ReportEditor-20261116'))
    expect([...parts.byRun].map(([k, v]) => [k, v.usd])).toEqual([
      ['qa-wdio-fix-jobs/ReportEditor-20261116', 11.439905], ['qa-wdio-fix-jobs/ReportEditor-20261116-slice2', 0],
    ])
    expect(parts.groups.map((g) => [g.runs, g.usd])).toEqual([
      [['qa-wdio-fix-jobs/ReportEditor-20261116', 'qa-wdio-fix-jobs/ReportEditor-20261116-slice2'], 40.78938840000001],
    ])
    expect(parts).toMatchObject({ rest: 19.6554324, reconciled: true, transcriptFound: true })
    expect(parts.groups[0].tokens).toBeGreaterThan(0)
  })

  it('reads a Codex summary with no transcript as unreconciled, usd unknown', () => {
    const parts = sessionPartsOf(summaryOf(1, 'defect-verify/BCFR-6572/20261125T0240Z-codex'))
    expect(parts).toMatchObject({ rest: null, reconciled: false, transcriptFound: false })
    expect(parts.byRun.get('defect-verify/BCFR-6572/20261125T0240Z-codex')).toEqual({ usd: null, tokens: null })
  })

  it('reads a summary written before the per-run lists as one part (several runs → a group)', () => {
    const parts = sessionPartsOf({ transcriptFound: true, notRecorded: { runs: ['a', 'b'], usd: 2, tokens: null }, shared: { runs: [] } })
    expect(parts.byRun.size).toBe(0)
    expect(parts.groups).toEqual([{ id: 'a + b', runs: ['a', 'b'], usd: 2, tokens: null }])
  })
})

describe('tokenSum', () => {
  it('adds the four token counts, null when any is missing', () => {
    expect(tokenSum({ input: 1, output: 2, cacheRead: 3, cacheCreation: 4 })).toBe(10)
    expect(tokenSum({ input: 1 })).toBeNull()
    expect(tokenSum(null)).toBeNull()
  })
})
