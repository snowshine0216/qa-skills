// The `feature` and `pipeline` dimensions (SPEC-by-function §6). Pure.
import { describe, expect, it } from 'vitest'
import { breakdown, computeOne } from '../../lib/metrics/compute.mjs'
import { NO_FEATURE, dimValues, familyOfRef, featuresOf } from '../../lib/metrics/dims.mjs'
import { rowPredicate } from '../../lib/metrics/filters.mjs'

const row = (lane, id, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-11-10', project: 'BCIN', view: null, job: null, model: null, source: { kind: 't', ref: 't', hash: null, readAt: 'x' }, facts, corrections: [], verdictOverride: null, ...extra })

describe('featuresOf (the Jira key, per lane)', () => {
  it.each([
    ['pipeline-tc', { tc: 'BCIN-9416_12' }, ['BCIN-9416']],
    ['pipeline-tc', { tc: 'TC85100_3' }, [NO_FEATURE]],
    ['formal', { kind: 'plan', folder: 'BCIN-6386-formal' }, ['BCIN-6386']],
    ['formal', { kind: 'pbt-run', featureKey: 'BCIN-6386', folder: null }, ['BCIN-6386']],
    ['formal', { kind: 'surface' }, [NO_FEATURE]],
    ['fix', { tc: 'BCDA-12_01' }, ['BCDA-12']],
    ['plan-scenario', { key: 'BCIN-1140' }, ['BCIN-1140']],
    ['author-pr', { key: 'BCIN-9' }, ['BCIN-9']],
    ['run-finding', { feature: 'BCIN-1140-web' }, ['BCIN-1140']],
    ['escape', { feature: null }, [NO_FEATURE]],
    ['defect', { featureKeys: ['BCIN-2', 'BCIN-1'] }, ['BCIN-1', 'BCIN-2']],
    ['verify', { featureKeys: [] }, [NO_FEATURE]],
  ])('%s %j → %j', (lane, facts, expected) => {
    expect(featuresOf(row(lane, 'x', facts))).toEqual(expected)
  })

  it('a session row takes the features settle recorded for the rows it paid for, never a guess from ids', () => {
    const session = row('session-usage', 'claude:s1', { attribution: { class: 'single', rowIds: ['run-finding:BCIN-1140-web:r1:expected:BCIN-10815'], features: ['BCIN-1140'] } })
    expect(featuresOf(session)).toEqual(['BCIN-1140'])
    expect(featuresOf(row('session-usage', 'claude:s2', { attribution: { class: 'single', rowIds: ['pipeline-tc:2026-11-06:JOB:BCIN-9416_12'] } }))).toEqual([NO_FEATURE])
  })
})

describe('familyOfRef (the report family a ref or view group names)', () => {
  it.each([
    ['20261116-reporteditor/review.html', '', 'ReportEditor'],
    ['qa-runs/x.json', 'ReportEditor-Nightly', 'ReportEditor'],
    ['20261116-afternoon/x.json', '', 'Afternoon'],
    ['', '', 'Afternoon'],
  ])('%j + %j → %s', (ref, group, expected) => {
    expect(familyOfRef(ref, group)).toBe(expected)
  })
})

describe('dimValues, filter and breakdown', () => {
  it('pipeline = the report family of a pipeline TC; other lanes have none', () => {
    expect(dimValues(row('pipeline-tc', 'a', { tc: 'T' }, { source: { ref: '20261116-reporteditor/review.html' } }), 'pipeline')).toEqual(['ReportEditor'])
    expect(dimValues(row('pipeline-tc', 'b', { tc: 'T' }, { source: { ref: '20261116-afternoon/x.json' } }), 'pipeline')).toEqual(['Afternoon'])
    expect(dimValues(row('defect', 'c', {}), 'pipeline')).toEqual(['—'])
  })

  it('a feature filter keeps rows of that feature, including multi-feature defects', () => {
    const keep = rowPredicate({ feature: 'BCIN-2' })
    expect(keep(row('defect', 'd', { featureKeys: ['BCIN-1', 'BCIN-2'] }))).toBe(true)
    expect(keep(row('author-pr', 'e', { key: 'BCIN-1' }))).toBe(false)
    expect(rowPredicate({ feature: NO_FEATURE })(row('escape', 'f', { feature: null }))).toBe(true)
  })

  it('a two-feature defect counts once in the total, once in each feature group', () => {
    const receipts = [{ sourceId: 'jira', status: 'ok' }].map((r) => ({ ...r, startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    const defects = [row('defect', 'BCIN-10', { labels: ['ai-filed'], featureKeys: ['BCIN-1', 'BCIN-2'] }), row('defect', 'BCIN-11', { labels: ['ai-filed'], featureKeys: ['BCIN-1'] })]
    expect(computeOne('defect.count', defects, { receipts, asOf: '2026-11-30' }).count).toBe(2)
  })

  it('a defect on two features is in both feature groups', () => {
    const defects = [
      row('defect', 'BCIN-10', { labels: ['ai-filed'], featureKeys: ['BCIN-1', 'BCIN-2'], resolution: 'Done', mergedPrs: 1 }),
      row('defect', 'BCIN-11', { labels: ['ai-filed'], featureKeys: ['BCIN-1'], resolution: 'Done', mergedPrs: 1 }),
    ]
    const receipts = [{ sourceId: 'jira', status: 'ok' }, { sourceId: 'github', status: 'ok' }].map((r) => ({ ...r, startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    const groups = breakdown('defect.count', defects, { dim: 'feature', receipts, asOf: '2026-11-30' })
    expect(groups.map((g) => [g.key, g.result.count])).toEqual([['BCIN-1', 2], ['BCIN-2', 1]])
  })
})

describe('the `layer` and `rule` dimensions (SPEC-scorecard-areview §4, T21)', () => {
  const ar = (facts) => row('pipeline-tc', `areview:afternoon:2026-11-10:JOB:${facts.tc ?? 'TC1_01'}`, { origin: 'areview', ...facts })

  it.each([
    [{ decidedBy: 'rule', rule: 'R-SERVER-ERR' }, ['rule'], ['R-SERVER-ERR']],
    [{ decidedBy: 'llm', rule: null }, ['llm'], ['—']],
    [{ decidedBy: 'guardrail', rule: null }, ['guardrail'], ['—']],
    [{ decidedBy: 'owner', rule: 'R-CARRY' }, ['owner'], ['R-CARRY']],
    [{ decidedBy: null, rule: null }, ['—'], ['—']],
  ])('an areview call %j → layer %j, rule %j', (facts, layer, rule) => {
    expect(dimValues(ar(facts), 'layer')).toEqual(layer)
    expect(dimValues(ar(facts), 'rule')).toEqual(rule)
  })

  it('a Grok row and other lanes have no layer or rule (—), even when a fact by that name exists', () => {
    expect(dimValues(row('pipeline-tc', 'g', { tc: 'TC1_01', decidedBy: 'rule', rule: 'R-X' }), 'layer')).toEqual(['—'])
    expect(dimValues(row('fix', 'grok:TC1_01', { tc: 'TC1_01' }), 'rule')).toEqual(['—'])
  })
})

describe('Feature delivery dimensions (SPEC-feature-delivery §5): kind and AI tested', () => {
  it('a delivery-feature row gives its kind and yes / no; other rows give —', () => {
    expect(dimValues(row('delivery-feature', '26.12:BCIN-6386', { kind: 'er-story', aiTested: true }), 'kind')).toEqual(['er-story'])
    expect(dimValues(row('delivery-feature', '26.12:BCIN-6386', { kind: 'er-story', aiTested: true }), 'ai-tested')).toEqual(['yes'])
    expect(dimValues(row('delivery-feature', '26.12:BCIN-7001', { kind: 'feature', aiTested: false }), 'ai-tested')).toEqual(['no'])
    expect(dimValues(row('defect', 'BCIN-1', { featureKeys: [] }), 'kind')).toEqual(['—'])
  })
})
