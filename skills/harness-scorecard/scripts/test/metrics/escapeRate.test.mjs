// escape.rate population (METRICS-CATALOG §3; owner 2026-11-19): only defects on features qa-test-plan
// or qa-test-run worked on, i.e. parented by or linked to such a feature, the same population as the
// Jira filter the panel shows. Pure.
import { describe, expect, it } from 'vitest'
import { ESCAPE_RATE_METRICS, testedFeatures } from '../../lib/metrics/escapeRate.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-plan', 'qa-test-run'), asOf: '2026-11-19', includeUnits: true }
const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-19T00:00:00Z' }
const row = (id, lane, facts) => ({ id, lane, date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
const escape = (key, facts = {}) => row(`escape:${key}`, 'escape', { escape: false, escapeBasis: null, feature: null, aiClaimed: false, ...facts })
const defect = (key, facts = {}) => row(`defect:${key}`, 'defect', { key, labels: [], featureKeys: [], links: [], parent: null, ...facts })
const plan = (key) => row(`plan-scenario:${key}:plan`, 'plan-scenario', { kind: 'plan', key, folder: key })
const run = (key) => row(`run-finding:${key}-web:r1:run`, 'run-finding', { kind: 'run', planKey: key, feature: `${key}-web`, run: 'r1' })

const rows = [
  plan('BCIN-1140'), run('BCIN-6386'),
  escape('BCIN-1', { escape: true, escapeBasis: 'label' }), defect('BCIN-1', { featureKeys: ['BCIN-1140'] }),
  escape('BCIN-2'), defect('BCIN-2', { parent: 'BCIN-6386' }),
  escape('BCIN-3'), defect('BCIN-3', { links: ['BCIN-999', 'BCIN-6386'] }),
  escape('BCIN-4', { escape: true, escapeBasis: 'affected-customers' }), defect('BCIN-4', { featureKeys: ['BCIN-500'] }),
  escape('BCDA-5'), defect('BCDA-5'),
  escape('BCIN-6', { feature: 'BCIN-1140' }),
]
const result = ESCAPE_RATE_METRICS['escape.rate'](rows, ctx)
const unitsOf = (r) => Object.fromEntries(r.units.map((u) => [u.rowId, [u.hit, u.reason.text]]))

describe('testedFeatures', () => {
  it('the feature keys of plan rows and qa-test-run runs, once each, in key order', () => {
    expect(testedFeatures(rows)).toEqual(['BCIN-1140', 'BCIN-6386'])
  })
})

describe('escape.rate', () => {
  it('counts only defects parented by or linked to a tested feature; a defect on no tested feature is not a unit', () => {
    expect([result.k, result.n]).toEqual([1, 4])
    expect(unitsOf(result)).toEqual({
      'escape:BCIN-1': [true, 'customer escape: ai-escaped label · on BCIN-1140'],
      'escape:BCIN-2': [false, 'no ai-escaped label and no Affected Customers: not a customer escape · on BCIN-6386'],
      'escape:BCIN-3': [false, 'no ai-escaped label and no Affected Customers: not a customer escape · on BCIN-6386'],
      'escape:BCIN-6': [false, 'no ai-escaped label and no Affected Customers: not a customer escape · on BCIN-1140'],
    })
  })
  it('a customer escape on a feature no AI skill worked on is outside the rate', () => {
    expect(result.units.map((u) => u.rowId)).not.toContain('escape:BCIN-4')
  })
  it('with no plan or run, nothing to measure', () => {
    expect(ESCAPE_RATE_METRICS['escape.rate']([escape('BCIN-1', { escape: true })], ctx).n).toBe(0)
  })
})
