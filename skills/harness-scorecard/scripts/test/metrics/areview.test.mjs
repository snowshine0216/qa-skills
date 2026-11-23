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

  it('catalog title: possible-prod cards complete enough to reproduce', () => {
    expect(catalogEntry('areview.field-completeness').title).toBe('Possible-prod cards complete enough to reproduce')
  })

  it('hit by hand: the call\'s own conclusive hand verdict reproduced it although STR fields were unresolved (TC83617)', () => {
    const rows = [
      ar('H1', { triage: 'possible-prod', fieldsComplete: false, unresolvedFields: ['steps', 'account'], hand: 'hand-pass', handVerdict: 'PASS' }),
      ar('H2', { triage: 'possible-prod', fieldsComplete: null, hand: 'product', handVerdict: 'FAIL PRODUCT' }),
      ar('H3', { triage: 'possible-prod', fieldsComplete: false, unresolvedFields: ['steps'], hand: 'hand-pass', handVerdict: 'PASS', inherited: true }),
      ar('H4', { triage: 'possible-prod', fieldsComplete: null, hand: 'fallback', handVerdict: 'INCONCLUSIVE' }),
    ]
    const r = PIPELINE_METRICS['areview.field-completeness'](rows, { ...ctx, includeUnits: true })
    expect(r).toMatchObject({ k: 2, n: 3, pending: 1 })
    const byKey = Object.fromEntries(r.units.map((u) => [u.row.facts.tc, u]))
    expect(byKey.H1).toMatchObject({ hit: true, reason: { code: 'REPRODUCED_BY_HAND', text: 'reproduced by the hand check (PASS) although STR fields were unresolved: steps, account' } })
    expect(byKey.H2).toMatchObject({ hit: true, reason: { code: 'REPRODUCED_BY_HAND' } })
    expect(byKey.H3).toMatchObject({ hit: false, reason: { code: 'UNRESOLVED', text: 'unresolved: steps' } })
    expect(byKey.H4).toMatchObject({ hit: null })
  })

  it('a fully resolved call is a hit with no reason; an inherited conclusive verdict does not rescue a null call', () => {
    const rows = [
      ar('A1', { triage: 'possible-prod', fieldsComplete: true, unresolvedFields: [] }),
      ar('A2', { triage: 'possible-prod', fieldsComplete: null, hand: 'product', inherited: true }),
    ]
    const r = PIPELINE_METRICS['areview.field-completeness'](rows, { ...ctx, includeUnits: true })
    expect(r).toMatchObject({ k: 1, n: 1, pending: 1 })
    expect(r.units[0]).toMatchObject({ hit: true, reason: null })
  })

  it('unavailable: no POSSIBLE PROD call', () => {
    expect(run('areview.field-completeness', [ar('A1', { triage: 'script', fieldsComplete: true })])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', n: 0 })
  })
})

describe('areview.field-completeness: a quarantined case rescued by its hand check', () => {
  it('says the fields are unknown, not unresolved', () => {
    const row = ar('Q1', { triage: 'possible-prod', fieldsComplete: null, unresolvedFields: null, hand: 'hand-pass', handVerdict: 'PASS', inherited: false })
    const result = PIPELINE_METRICS['areview.field-completeness']([row], { ...ctx, includeUnits: true })
    expect(result.units[0]).toMatchObject({ hit: true, reason: { code: 'REPRODUCED_BY_HAND', text: 'reproduced by the hand check (PASS) although the case file was quarantined (fields unknown)' } })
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
