// areview.field-completeness and areview.rule-share (SPEC-scorecard-areview §4, T21). Pure: rows in,
// Result out; each metric in its ok, pending and unavailable states.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { allSources, tc } from './fixtures.mjs'
import { ar } from './clearanceFixtures.mjs'

const ctx = { sources: allSources('areview-summary', 'areview-hand', 'areview-outcomes'), asOf: '2026-11-14' }
const run = (id, rows) => PIPELINE_METRICS[id](rows, ctx)

describe('areview.field-completeness: are possible-prod cards complete enough to reproduce?', () => {
  it('catalog: a rate over POSSIBLE PROD first calls, higher is better, read from the summary and cases', () => {
    expect(catalogEntry('areview.field-completeness')).toMatchObject({ kind: 'rate', better: 'higher', requiredSources: ['areview-summary'] })
  })

  it('ok: k = calls whose every STR field resolved, n = POSSIBLE PROD first calls', () => {
    const rows = [
      ar('A1', { triage: 'possible-prod', fieldsComplete: true }),
      ar('A2', { triage: 'possible-prod', fieldsComplete: false }),
      ar('A3', { triage: 'possible-prod', fieldsComplete: true, hand: 'fallback' }), // every call, hand-check outcome aside
      ar('A4', { triage: 'script', fieldsComplete: false }),
      ar('A5', { triage: 'possible-prod', fieldsComplete: true, inSummary: false }),
      tc('G1', { triage: 'possible-prod', fieldsComplete: false }),
    ]
    expect(run('areview.field-completeness', rows)).toMatchObject({ state: 'ok', k: 2, n: 3, pending: 0 })
  })

  it('pending: a call whose case file was quarantined (fieldsComplete null) is unknown, never a miss', () => {
    const rows = [ar('A1', { triage: 'possible-prod', fieldsComplete: true }), ar('A2', { triage: 'possible-prod', fieldsComplete: null })]
    expect(run('areview.field-completeness', rows)).toMatchObject({ state: 'ok', k: 1, n: 1, pending: 1 })
  })

  it('unavailable: no POSSIBLE PROD call', () => {
    expect(run('areview.field-completeness', [ar('A1', { triage: 'script', fieldsComplete: true })])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', n: 0 })
  })
})

describe('areview.rule-share: how much is decided without the LLM?', () => {
  it('catalog: a rate over assessed TCs, higher is better (efficiency)', () => {
    expect(catalogEntry('areview.rule-share')).toMatchObject({ kind: 'rate', better: 'higher', requiredSources: ['areview-summary'] })
  })

  it('ok: k = assessed TCs whose decidedBy family is rule; NOT ASSESSED and hand-only rows are left out', () => {
    const rows = [
      ar('A1', { triage: 'known', decidedBy: 'rule' }),
      ar('A2', { triage: 'possible-prod', decidedBy: 'llm' }),
      ar('A3', { triage: 'script', decidedBy: 'guardrail' }),
      ar('A4', { triage: 'env', decidedBy: 'owner' }),
      ar('A5', { triage: 'not-assessed', decidedBy: 'rule' }),
      ar('A6', { triage: 'script', decidedBy: 'rule', inSummary: false }),
      tc('G1', { triage: 'script', decidedBy: 'rule' }),
    ]
    expect(run('areview.rule-share', rows)).toMatchObject({ state: 'ok', k: 1, n: 4, pending: 0 })
  })

  it('pending: never (the decision is known when the run renders)', () => {
    expect(run('areview.rule-share', [ar('A1', { triage: 'script', decidedBy: null })])).toMatchObject({ k: 0, n: 1, pending: 0 })
  })

  it('unavailable: no assessed TC', () => {
    expect(run('areview.rule-share', [ar('A1', { triage: 'not-assessed', decidedBy: 'rule' })])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })
})
