// Metric families by origin (SPEC-scorecard-areview §3): review.* / misclassified / fallback / hand.*
// score Grok rows (a row without facts.origin is Grok), areview.* / areviewhand.* score
// automation-review rows, with identical definitions. Each family settles only within its origin, so
// Grok numbers never move because areview rows arrived. Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS, prodCallUnits } from '../../lib/metrics/pipeline.mjs'
import { TURNAROUND_METRICS } from '../../lib/metrics/turnaround.mjs'
import { CATALOG, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { originOf } from '../../lib/ledger/origin.mjs'
import { allSources, defect, GROK_SOURCES, tc } from './fixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...GROK_SOURCES, ...AREVIEW_SOURCES, 'jira', 'qa-wdio-fix-jobs'), asOf: '2026-11-14' }
const run = (id, rows) => PIPELINE_METRICS[id](rows, ctx)
const ar = (id, facts = {}) => tc(id, { origin: 'areview', inSummary: true, ...facts }, { id: `pipeline-tc:areview:afternoon:2026-11-01:JOB:${id}` })

const grokRows = [
  tc('G1', { triage: 'possible-prod', hand: 'product' }),
  tc('G2', { triage: 'possible-prod', hand: 'hand-pass' }),
  tc('G3', { triage: 'not-assessed' }),
  tc('G4', { triage: 'script', hand: 'fallback', fallbackReason: 'credentials' }),
]
const areviewRows = [
  ar('A1', { triage: 'possible-prod', hand: 'product' }),
  ar('A2', { triage: 'image' }),
  ar('A3', { triage: 'possible-prod' }),
]

describe('originOf', () => {
  it('a row without facts.origin is grok', () => {
    expect(originOf(tc('X'))).toBe('grok')
    expect(originOf(ar('Y'))).toBe('areview')
  })
})

describe('the catalog names both families (catalog rule: a metric not in the catalog does not exist)', () => {
  it('areview.* mirrors review.* and misclassified, plus script- and image-precision (T20); areviewhand.* has the approved hand metrics', () => {
    const ids = CATALOG.map((e) => e.id)
    expect(ids).toEqual(expect.arrayContaining([
      'areview.coverage', 'areview.prod-precision', 'areview.unchecked-prod', 'areview.prod-recall-observed', 'areview.misclassified',
      'areview.script-precision', 'areview.image-precision',
      'areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed',
    ]))
    expect(ids.filter((id) => id.startsWith('areview'))).toHaveLength(14) // + field-completeness, rule-share, blocked-by-scope (T21), hand recall (T22c), fallback (T4); on-schedule removed (D4)
  })

  it('the areview entries read the areview receipts, with the review.* kinds and directions', () => {
    expect(catalogEntry('areview.coverage')).toMatchObject({ kind: 'rate', better: 'higher', requiredSources: ['areview-summary'] })
    expect(catalogEntry('areview.prod-precision')).toMatchObject({ better: 'higher', requiredSources: ['areview-summary', 'areview-hand'] })
    expect(catalogEntry('areview.unchecked-prod')).toMatchObject({ better: 'lower', requiredSources: ['areview-summary', 'areview-hand'] })
    expect(catalogEntry('areview.misclassified')).toMatchObject({ better: 'lower', optionalSources: ['qa-wdio-fix-jobs', 'areview-fix', 'jira'] })
    expect(catalogEntry('areviewhand.conclusive')).toMatchObject({ requiredSources: ['areview-hand'] })
    expect(catalogEntry('areviewhand.product-precision')).toMatchObject({ requiredSources: ['areview-hand', 'jira'] })
    expect(catalogEntry('areviewhand.product-recall-observed')).toMatchObject({
      kind: 'rate', better: 'higher', requiredSources: ['areview-hand'], optionalSources: ['qa-wdio-fix-jobs', 'areview-fix', 'jira'],
    })
  })
})

describe('review.* and hand.* score Grok rows only', () => {
  it('Grok numbers are the same with or without areview rows', () => {
    const ids = ['review.coverage', 'review.prod-precision', 'review.unchecked-prod', 'review.prod-recall-observed', 'misclassified', 'hand.conclusive', 'hand.product-precision', 'hand.product-recall-observed', 'fallback']
    ids.forEach((id) => {
      const strip = ({ unitCount, ...r }) => ({ ...r, unitCount })
      expect(strip(run(id, [...grokRows, ...areviewRows]))).toEqual(strip(run(id, grokRows)))
    })
    expect(run('review.coverage', [...grokRows, ...areviewRows])).toMatchObject({ k: 3, n: 4 })
  })

  it('an areview hand verdict on the same TC does not settle a Grok call (cross-origin settlement is T20)', () => {
    const rows = [tc('T1', { triage: 'possible-prod' }), ar('T1', { triage: 'possible-prod', hand: 'product' })]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 0, n: 0, pending: 1 })
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 1, n: 1, pending: 0 })
  })
})

describe('areview.* and areviewhand.*: the same definitions over areview rows', () => {
  it('coverage, precision, unchecked and hand conclusive count only areview rows', () => {
    const rows = [...grokRows, ...areviewRows, ar('A4', { triage: 'not-assessed' })]
    expect(run('areview.coverage', rows)).toMatchObject({ k: 3, n: 4 })
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 1, n: 1, pending: 1 })
    expect(run('areview.unchecked-prod', rows)).toMatchObject({ k: 1, n: 2 })
    expect(run('areviewhand.conclusive', rows)).toMatchObject({ k: 1, n: 1 })
  })

  it('recall and misclassified use the shared evidence lanes (a real defect naming the TC)', () => {
    const rows = [ar('A9', { triage: 'image', jiraKeys: ['BCIN-1'] }), defect('BCIN-1', { tcs: ['A9'], resolution: 'Done', mergedPrs: 1 }, { date: '2026-11-03' })]
    expect(run('areview.prod-recall-observed', rows).n).toBe(run('areview.misclassified', rows).n)
    expect(run('areview.misclassified', rows).k + run('areview.prod-recall-observed', rows).k).toBe(run('areview.misclassified', rows).n)
  })

  it('identical definitions: each areview metric over areview rows equals its Grok twin over the same rows as Grok', () => {
    const facts = [
      ['A1', { triage: 'possible-prod', hand: 'product', jiraKeys: ['BCIN-7'] }], ['A2', { triage: 'possible-prod', hand: 'hand-pass' }],
      ['A3', { triage: 'image', jiraKeys: ['BCIN-8'] }], ['A4', { triage: 'not-assessed', hand: 'fallback' }], ['A5', { triage: 'possible-prod' }],
    ]
    const evidence = [defect('BCIN-7', { tcs: ['A1'] }), defect('BCIN-8', { tcs: ['A3'], resolution: 'Done', mergedPrs: 1 }, { date: '2026-11-03' })]
    const asAreview = [...facts.map(([id, f]) => ar(id, f)), ...evidence]
    const asGrok = [...facts.map(([id, f]) => tc(id, { inSummary: true, ...f })), ...evidence]
    const twins = [
      ['areview.coverage', 'review.coverage'], ['areview.prod-precision', 'review.prod-precision'], ['areview.unchecked-prod', 'review.unchecked-prod'],
      ['areview.prod-recall-observed', 'review.prod-recall-observed'], ['areview.misclassified', 'misclassified'],
      ['areviewhand.conclusive', 'hand.conclusive'], ['areviewhand.product-precision', 'hand.product-precision'],
      ['areviewhand.product-recall-observed', 'hand.product-recall-observed'],
    ]
    const numbers = ({ state, k, n, pending, value }) => ({ state, k, n, pending, value })
    twins.forEach(([areview, grok]) => expect([areview, numbers(run(areview, asAreview))]).toEqual([areview, numbers(run(grok, asGrok))]))
  })
})

describe('shared consumers keep Grok-only scopes', () => {
  it('prodCallUnits: per origin, or both when no origin is named (the owner queue)', () => {
    const rows = [...grokRows, ...areviewRows]
    expect(prodCallUnits(rows, 'grok').map((u) => u.row.facts.tc)).toEqual(['G1', 'G2'])
    expect(prodCallUnits(rows, 'areview').map((u) => u.row.facts.tc)).toEqual(['A1', 'A3'])
    expect(prodCallUnits(rows).map((u) => u.row.facts.tc)).toEqual(['G1', 'G2', 'A1', 'A3'])
  })

  it('turnaround.hand-verdict measures the Grok Test Bot only', () => {
    const rows = [tc('G1', { hand: 'product', handAt: '2026-11-03', inSummary: true }), ar('A1', { hand: 'product', handAt: '2026-11-11' })]
    expect(TURNAROUND_METRICS['turnaround.hand-verdict'](rows, ctx)).toMatchObject({ n: 1, median: 2 })
  })
})
