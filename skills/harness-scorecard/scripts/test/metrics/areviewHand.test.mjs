// The areviewhand.* family scores the executor's own hand verdict (T21): a person-recorded verdict
// settles the call for areview.*, never stands in for the hand check. areviewhand.blocked-by-scope
// (SPEC-scorecard-areview §4, clarified 2026-11-19): how often the scope guard stops a check. Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { allSources, tc } from './fixtures.mjs'
import { ar } from './clearanceFixtures.mjs'

const ctx = { sources: allSources('areview-summary', 'areview-hand', 'areview-outcomes', 'grok-summary-json', 'grok-hand-report'), asOf: '2026-11-14' }
const run = (id, rows) => PIPELINE_METRICS[id](rows, ctx)
const checked = (id, handVerdict, hand = 'fallback', extra = {}) => ar(id, { triage: 'possible-prod', hand, handVerdict, handBy: 'hand-check', ...extra })

describe('areviewhand.* read the executor verdict, not a person-recorded one', () => {
  const executor = { hand: 'fallback', fallbackReason: 'inconclusive', handAt: '2026-11-02', handVerdict: 'INCONCLUSIVE (no output)', inherited: false, known: false, jiraKeys: [], runId: 'afternoon:2026-11-01' }
  const rows = [
    ar('A1', { triage: 'possible-prod', hand: 'hand-pass', handVerdict: 'PASS', handBy: 'person', executorHand: executor }),
    ar('A2', { triage: 'possible-prod', hand: 'product', handVerdict: 'FAIL PRODUCT', handBy: 'person', executorHand: null }),
    checked('A3', 'PASS', 'hand-pass'),
  ]

  it('conclusive: the executor said INCONCLUSIVE on A1 (a miss), A2 had no hand check (not a unit)', () => {
    expect(run('areviewhand.conclusive', rows)).toMatchObject({ k: 1, n: 2 })
  })

  it('the person verdict still settles the call for areview.prod-precision', () => {
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 1, n: 3, pending: 0 })
  })

  it('rows without handBy (older reads) keep their hand facts', () => {
    expect(run('areviewhand.conclusive', [ar('A1', { hand: 'product' })])).toMatchObject({ k: 1, n: 1 })
  })
})

describe('areviewhand.blocked-by-scope: how often does the scope guard stop a check?', () => {
  it('catalog: a rate over hand checks, lower is better, read from the hand results', () => {
    expect(catalogEntry('areviewhand.blocked-by-scope')).toMatchObject({ kind: 'rate', better: 'lower', requiredSources: ['areview-hand'] })
  })

  it('ok: k = INCONCLUSIVE (scope violation) or BLOCKED (owner stop); n = hand checks (as areviewhand.conclusive)', () => {
    const rows = [
      checked('A1', 'INCONCLUSIVE (scope violation)'),
      checked('A2', 'BLOCKED (owner stop)'),
      checked('A3', 'BLOCKED (unresolved account)'),
      checked('A4', 'INCONCLUSIVE (no output)'),
      checked('A5', 'PASS', 'hand-pass'),
      checked('A6', 'INCONCLUSIVE (scope violation)', 'fallback', { inherited: true }),
      ar('A7', { triage: 'script' }),
      tc('G1', { triage: 'possible-prod', hand: 'fallback', handVerdict: 'BLOCKED (owner stop)' }),
    ]
    expect(run('areviewhand.blocked-by-scope', rows)).toMatchObject({ state: 'ok', k: 3, n: 6, pending: 0 })
  })

  it('a person-recorded verdict is not a check: the executor verdict behind it counts', () => {
    const executor = { hand: 'fallback', fallbackReason: 'inconclusive', handAt: '2026-11-02', handVerdict: 'INCONCLUSIVE (scope violation)', inherited: false, known: false, jiraKeys: [], runId: 'afternoon:2026-11-01' }
    const rows = [ar('A1', { hand: 'product', handVerdict: 'FAIL PRODUCT', handBy: 'person', executorHand: executor })]
    expect(run('areviewhand.blocked-by-scope', rows)).toMatchObject({ k: 1, n: 1 })
  })

  it('pending: never (the verdict is final when recorded)', () => {
    expect(run('areviewhand.blocked-by-scope', [checked('A1', 'PASS', 'hand-pass')])).toMatchObject({ k: 0, n: 1, pending: 0 })
  })

  it('unavailable: no hand check', () => {
    expect(run('areviewhand.blocked-by-scope', [ar('A1', { triage: 'possible-prod' })])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })
})
