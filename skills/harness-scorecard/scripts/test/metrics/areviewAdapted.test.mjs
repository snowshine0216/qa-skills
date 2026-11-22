// The Grok-era review metrics adapted to automation-review (SPEC-verify-areview-cost §4.2, owner
// decision D6, T4): areview.fallback, turnaround.hand-verdict:areview and the adapted settle evidence
// (fix rows of either origin, no page-revision step on areview rows). Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { TURNAROUND_METRICS } from '../../lib/metrics/turnaround.mjs'
import { SOURCES, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { functionById } from '../../lib/metrics/functions.mjs'
import { allSources, fix, GROK_SOURCES, tc } from './fixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...GROK_SOURCES, ...AREVIEW_SOURCES, 'jira', 'qa-wdio-fix-jobs'), asOf: '2026-11-30' }
const run = (id, rows) => PIPELINE_METRICS[id](rows, ctx)
const turnaround = (id, rows) => TURNAROUND_METRICS[id](rows, ctx)
const RUN_ID = 'afternoon:2026-11-01'
const ar = (id, facts = {}) => tc(id, { origin: 'areview', inSummary: true, runId: RUN_ID, ...facts }, { id: `pipeline-tc:areview:afternoon:2026-11-01:JOB:${id}` })
const runRow = (runId, startedAt) => ({
  id: `areview-run:${runId}`, lane: 'areview-run', date: runId.split(':')[1], project: null, view: null, job: null, model: null,
  facts: { runId, profile: 'afternoon', state: 're-rendered', complete: true, startedAt, endedAt: null, phases: [] },
  source: { kind: 'areview-run', ref: 'run.json', hash: null, readAt: '2026-11-30T00:00:00Z' }, corrections: [], verdictOverride: null,
})
const directFix = (tcId, facts, date = '2026-11-03') => fix(tcId, { origin: 'direct', ...facts }, { id: `fix:direct:${tcId}:${date}`, date })

describe('areview.fallback: failed TCs the pipeline gave up on', () => {
  const rows = [
    ar('A1', { triage: 'not-assessed' }),
    ar('A2', { triage: 'script', hand: 'fallback', handVerdict: 'BLOCKED (unresolved account)' }),
    ar('A3', { triage: 'possible-prod', hand: 'product' }),
    ar('A4', { triage: 'image' }),
    ar('A5', { triage: 'script', hand: 'fallback', inSummary: false }),
    tc('G1', { triage: 'not-assessed' }),
  ]

  it('unit = failed TC of an automation-review run in its summary; hit = NOT ASSESSED or a BLOCKED / INCONCLUSIVE / ENV HOLD hand check', () => {
    expect(run('areview.fallback', rows)).toMatchObject({ state: 'ok', k: 2, n: 4, pending: 0 })
  })

  it('is the Grok fallback definition over areview rows', () => {
    const asGrok = rows.filter((r) => r.facts.origin === 'areview').map((r) => tc(r.facts.tc, { ...r.facts, origin: undefined }))
    const numbers = ({ k, n, pending }) => ({ k, n, pending })
    expect(numbers(run('areview.fallback', rows))).toEqual(numbers(run('fallback', asGrok)))
  })

  it("reads the call's own hand check: a person's later verdict does not hide the executor's BLOCKED", () => {
    const executorHand = { hand: 'fallback', fallbackReason: 'owner-stop', handAt: '2026-11-02', handVerdict: 'BLOCKED (owner stop)', inherited: false, known: false, jiraKeys: [], runId: RUN_ID }
    const person = ar('A6', { triage: 'script', hand: 'hand-pass', handBy: 'person', executorHand })
    expect(run('areview.fallback', [person])).toMatchObject({ k: 1, n: 1 })
  })

  it('catalog: an areview rate, lower is better, on the Automation review tab', () => {
    expect(catalogEntry('areview.fallback')).toMatchObject({ kind: 'rate', better: 'lower', requiredSources: ['areview-summary', 'areview-hand'] })
    expect(catalogEntry('areview.fallback').dims).toEqual(expect.arrayContaining(['layer', 'rule']))
    expect(functionById('automation-review').metrics).toContain('areview.fallback')
  })
})

describe('turnaround.hand-verdict:areview: run created → hand verdict, per hand-checked TC', () => {
  const ID = 'turnaround.hand-verdict:areview'

  it('days from the run.json created instant to the hand verdict; median, p75 and n', () => {
    const rows = [
      runRow(RUN_ID, '2026-11-01T05:00:00Z'),
      ar('A1', { hand: 'product', handAt: '2026-11-02' }),
      ar('A2', { hand: 'fallback', handAt: '2026-11-04' }),
      ar('A3', { triage: 'possible-prod' }),
      tc('G1', { hand: 'product', handAt: '2026-11-09', inSummary: true }),
    ]
    expect(turnaround(ID, rows)).toMatchObject({ kind: 'duration', state: 'ok', median: 2, p75: 2.5, n: 2, tooFew: true })
  })

  it('a missing date leaves the unit out (no run created instant, no hand date), never estimated', () => {
    const rows = [
      runRow(RUN_ID, '2026-11-01T05:00:00Z'),
      ar('A1', { hand: 'product', handAt: '2026-11-03' }),
      ar('A2', { hand: 'product', handAt: null }),
      ar('A3', { hand: 'product', handAt: '2026-11-05', runId: 'afternoon:2026-11-02' }),
    ]
    expect(turnaround(ID, rows)).toMatchObject({ median: 2, n: 1, notes: { dropped: { missingDate: 2, reversed: 0 } } })
  })

  it('the Grok turnaround still measures the Grok Test Bot only', () => {
    const rows = [runRow(RUN_ID, '2026-11-01T05:00:00Z'), ar('A1', { hand: 'product', handAt: '2026-11-02' }), tc('G1', { hand: 'product', handAt: '2026-11-04', inSummary: true })]
    expect(turnaround('turnaround.hand-verdict', rows)).toMatchObject({ median: 3, n: 1 })
  })

  it('catalog: a duration over the automation-review sources, listed on the Automation review tab', () => {
    expect(catalogEntry(ID)).toMatchObject({ kind: 'duration', better: 'lower', requiredSources: ['areview-summary', 'areview-hand'] })
    expect(functionById('automation-review').turnaround).toContain(ID)
  })
})

describe('settle evidence adapted for areview rows', () => {
  it('a bounce of a direct qa-wdio-fix-jobs fix proves product (settles the unit: was pending)', () => {
    const call = ar('A1', { triage: 'possible-prod' })
    expect(run('areview.prod-precision', [call])).toMatchObject({ k: 0, n: 0, pending: 1 })
    const bounced = directFix('A1', { bounced: true, bouncedAt: '2026-11-03', outcome: 'abandoned' })
    expect(run('areview.prod-precision', [call, bounced])).toMatchObject({ k: 1, n: 1, pending: 0 })
    expect(run('areview.misclassified', [ar('A2', { triage: 'script' }), directFix('A2', { bounced: true, bouncedAt: '2026-11-03' })])).toMatchObject({ k: 1, n: 1 })
  })

  it('a direct script fix that stayed green 14 days proves a false prod call (settles the unit: was pending)', () => {
    const rows = [ar('A1', { triage: 'possible-prod' }), directFix('A1', { outcome: 'green' })]
    expect(run('areview.prod-precision', rows)).toMatchObject({ k: 0, n: 1, pending: 0 })
  })

  it('a review-page revision (Grok pages only) settles no areview call', () => {
    const fromProd = ar('A1', { triage: 'possible-prod', finalTriage: 'script' })
    expect(run('areview.prod-precision', [fromProd])).toMatchObject({ k: 0, n: 0, pending: 1 })
    expect(run('review.prod-precision', [tc('G1', { triage: 'possible-prod', finalTriage: 'script', inSummary: true })])).toMatchObject({ k: 0, n: 1 })
    expect(run('areview.prod-precision', [ar('A2', { triage: 'possible-prod', finalTriage: 'known' })])).toMatchObject({ n: 0, pending: 1 })
    expect(run('areview.prod-precision', [ar('A3', { triage: 'possible-prod', hand: 'fallback', finalTriage: 'script' })])).toMatchObject({ state: 'unavailable', pending: 0 })
    expect(run('areview.misclassified', [ar('A4', { triage: 'script', finalTriage: 'possible-prod' })])).toMatchObject({ state: 'unavailable', n: 0 })
  })

  it("areview.* and areviewhand.* read qa-wdio-fix-jobs and areview-fix as optional evidence, never the Grok fix artifacts", () => {
    expect(SOURCES).toContain('areview-fix')
    const withFixEvidence = ['areview.prod-recall-observed', 'areview.misclassified', 'areview.script-precision', 'areview.image-precision', 'areviewhand.product-recall-observed']
    withFixEvidence.forEach((id) => expect([id, catalogEntry(id).optionalSources]).toEqual([id, ['qa-wdio-fix-jobs', 'areview-fix', 'jira']]))
    const areviewIds = ['areview.coverage', 'areview.prod-precision', 'areview.fallback', 'areviewhand.conclusive', ...withFixEvidence]
    areviewIds.forEach((id) => expect(catalogEntry(id).optionalSources).not.toContain('grok-fix-artifacts'))
  })

  it('areview-fix has no reader yet: its absence never makes a metric partial', () => {
    const rows = [ar('A9', { triage: 'image' }), directFix('A9', { bounced: true, bouncedAt: '2026-11-03' })]
    expect(run('areview.misclassified', rows)).toMatchObject({ state: 'ok', reasons: [] })
  })
})

describe('titles on the Automation review tab drop the automation-review prefix (ids unchanged)', () => {
  it('no areview / areviewhand catalog title starts with "automation-review"', () => {
    const ids = ['areview.coverage', 'areview.prod-precision', 'areview.fallback', 'areview.rule-share', 'areviewhand.conclusive', 'areviewhand.blocked-by-scope', 'turnaround.hand-verdict:areview']
    ids.forEach((id) => expect([id, catalogEntry(id).title]).not.toEqual([id, expect.stringMatching(/^automation-review/i)]))
    expect(catalogEntry('areview.prod-precision').title).toBe('Possible-prod confirmed')
    expect(catalogEntry('areviewhand.conclusive').title).toBe('Conclusive verdicts')
  })
})
