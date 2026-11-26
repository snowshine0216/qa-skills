// Pipeline metric families by origin (SPEC-scorecard-areview §3): areview.* / areviewhand.* score
// automation-review rows (facts.origin 'areview'). The Grok families (review.*, misclassified,
// fallback, hand.*) are removed (SPEC-verify-areview-cost §4.2, D6); a row without an origin is never
// scored. Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS, prodCallUnits } from '../../lib/metrics/pipeline.mjs'
import { CATALOG, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { allSources, defect, fix, tc } from './fixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...AREVIEW_SOURCES, 'jira', 'qa-wdio-fix-jobs', 'areview-fix'), asOf: '2026-11-14' }
const run = (id, rows) => PIPELINE_METRICS[id](rows, ctx)
const ar = (id, facts = {}) => tc(id, { origin: 'areview', inSummary: true, ...facts }, { id: `pipeline-tc:areview:afternoon:2026-11-01:JOB:${id}` })

// Rows with no origin: the Grok bots' rows, hidden where the ledger is read; never scored here either.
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

const GROK_IDS = [
  'review.coverage', 'review.prod-precision', 'review.unchecked-prod', 'review.prod-recall-observed', 'misclassified',
  'hand.conclusive', 'hand.product-precision', 'hand.product-recall-observed', 'fallback',
  'turnaround.hand-verdict', 'turnaround.fix-merge:fix',
]

describe('the catalog (catalog rule: a metric not in the catalog does not exist)', () => {
  it('areview.* has the review metrics plus script- and image-precision (T20); areviewhand.* has the approved hand metrics', () => {
    const ids = CATALOG.map((e) => e.id)
    expect(ids).toEqual(expect.arrayContaining([
      'areview.coverage', 'areview.prod-precision', 'areview.unchecked-prod', 'areview.prod-recall-observed', 'areview.misclassified',
      'areview.script-precision', 'areview.image-precision', 'areview.fallback',
      'areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed',
    ]))
    expect(ids.filter((id) => id.startsWith('areview'))).toHaveLength(18) // + attempts-mean, retry-cost-share, human-minutes, tc-fail-frequency (SPEC D6); field-completeness, rule-share, blocked-by-scope (T21), hand recall (T22c), fallback (T4); on-schedule removed (D4)
  })

  it('names no Grok metric and no Grok source (D6)', () => {
    const ids = CATALOG.map((e) => e.id)
    GROK_IDS.forEach((id) => expect(ids).not.toContain(id))
    CATALOG.forEach((e) => expect([...e.requiredSources, ...e.optionalSources].filter((s) => s.startsWith('grok-'))).toEqual([]))
    expect(Object.keys(PIPELINE_METRICS).filter((id) => GROK_IDS.includes(id))).toEqual([])
  })

  it('the areview entries read the areview receipts, with the review kinds and directions', () => {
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

describe('areview.* and areviewhand.* score automation-review rows only', () => {
  it('coverage, precision, unchecked and hand conclusive ignore rows without an origin', () => {
    const rows = [...grokRows, ...areviewRows, ar('A4', { triage: 'not-assessed' })]
    expect(run('areview.coverage', rows)).toMatchObject({ k: 3, n: 4 })
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 1, n: 1, pending: 1 })
    expect(run('areview.unchecked-prod', rows)).toMatchObject({ k: 1, n: 2 })
    expect(run('areviewhand.conclusive', rows)).toMatchObject({ k: 1, n: 1 })
  })

  it('a hand verdict on a row without an origin never settles an automation-review call', () => {
    const rows = [tc('T1', { triage: 'possible-prod', hand: 'product' }), ar('T1', { triage: 'possible-prod' })]
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 0, n: 0, pending: 1 })
  })

  it('recall and misclassified use the shared evidence lanes (a real defect naming the TC)', () => {
    const rows = [ar('A9', { triage: 'image', jiraKeys: ['BCIN-1'] }), defect('BCIN-1', { tcs: ['A9'], resolution: 'Done', mergedPrs: 1 }, { date: '2026-11-03' })]
    expect(run('areview.prod-recall-observed', rows).n).toBe(run('areview.misclassified', rows).n)
    expect(run('areview.misclassified', rows).k + run('areview.prod-recall-observed', rows).k).toBe(run('areview.misclassified', rows).n)
  })
})

// D6: a fix whose plan names a product cause (bounced) proves a product issue, whichever origin wrote
// it: a direct qa-wdio-fix-jobs run, or an automation-review fix folder (readers/areview/fixes.mjs).
describe('fix-bounce evidence from both fix origins (D6)', () => {
  const areviewFix = (id, facts) => fix(id, { origin: 'areview', disposition: 'proposal-only', ...facts }, {
    id: `fix:areview:${id}:2026-11-02`, source: { kind: 'areview-fix', ref: `automation-review/afternoon/2026-11-01/handoff/fix/${id}`, hash: null, readAt: 'x' },
  })
  const directFix = (id, facts) => fix(id, { origin: 'direct', ...facts }, { id: `fix:direct:${id}:2026-11-02` })
  const BOUNCE = { bounced: true, bouncedAt: '2026-11-02' }

  it.each([['automation-review', areviewFix], ['direct', directFix]])('a %s fix that bounced settles a possible-prod call as correct', (_, made) => {
    const rows = [ar('P1', { triage: 'possible-prod' }), made('P1', BOUNCE)]
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 1, n: 1, pending: 0 })
  })

  it.each([['automation-review', areviewFix], ['direct', directFix]])('a %s fix that bounced makes a script call misclassified', (_, made) => {
    const rows = [ar('S1', { triage: 'script' }), made('S1', BOUNCE)]
    expect(run('areview.misclassified', rows)).toMatchObject({ k: 1, n: 1 })
  })

  it('an automation-review fix that did not bounce is no product evidence', () => {
    const rows = [ar('P1', { triage: 'possible-prod' }), ar('S1', { triage: 'script' }), areviewFix('P1', { bounced: false }), areviewFix('S1', { bounced: false })]
    expect(run('areview.prod-precision', rows)).toMatchObject({ n: 0, pending: 1 })
    expect(run('areview.misclassified', rows)).toMatchObject({ state: 'unavailable' })
  })
})

describe('shared consumers', () => {
  it('prodCallUnits: the automation-review calls only (the owner queue)', () => {
    expect(prodCallUnits([...grokRows, ...areviewRows]).map((u) => u.row.facts.tc)).toEqual(['A1', 'A3'])
  })
})
