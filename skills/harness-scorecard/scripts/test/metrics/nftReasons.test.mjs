// Every unit of discovery coverage, plan approved and customer escapes says why it is in its group
// (SPEC-unit-details §1 N2, §2.1). Pure.
import { describe, expect, it } from 'vitest'
import { DEFECT_METRICS } from '../../lib/metrics/defect.mjs'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-plan', 'qa-test-run'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-18T00:00:00Z' }
const row = (id, lane, facts) => ({ id, lane, date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
const reasons = (result) => Object.fromEntries((result.units ?? []).map((u) => [u.rowId, [u.hit, u.reason?.text ?? null]]))

describe('defect.discovery-coverage reasons', () => {
  const defect = (key, facts) => row(`defect:${key}`, 'defect', { key, labels: [], resolution: null, onOwnedFeature: true, aiClaimed: false, featureKeys: ['BCIN-100'], ...facts })
  const rows = [
    defect('BCIN-1', { labels: ['ai-discovered'], aiClaimed: true }),
    defect('BCIN-2', { labels: ['ai-filed'], aiClaimed: true, featureKeys: ['BCIN-100', 'BCIN-200'] }),
    defect('BCIN-3', { featureKeys: [] }),
  ]
  it('a hit names its AI label and feature; a miss says a person filed it', () => {
    expect(reasons(DEFECT_METRICS['defect.discovery-coverage'](rows, ctx))).toEqual({
      'defect:BCIN-1': [true, 'ai-discovered label: discovered by AI · on BCIN-100, which you QA-own'],
      'defect:BCIN-2': [true, 'ai-filed label: discovered by AI · on BCIN-100, BCIN-200, which you QA-own'],
      'defect:BCIN-3': [false, 'no ai-discovered or ai-filed label: filed by a person (missing coverage) · on a feature you QA-own'],
    })
  })
})

describe('plan.approved reasons', () => {
  const plan = (folder, facts) => row(`plan-scenario:${folder}:plan`, 'plan-scenario', { kind: 'plan', key: 'BCIN-1', folder, caseCount: 20, ...facts })
  const rows = [
    plan('BCIN-1-web', { status: 'approved', statusRaw: 'approved' }),
    plan('BCIN-3', { key: 'BCIN-3', status: 'active', statusRaw: 'detailed', caseCount: null }),
    plan('BCIN-2', { key: 'BCIN-2', status: 'abandoned', statusRaw: 'abandoned' }),
  ]
  it('approved, still active or abandoned, with the status the plan itself gives', () => {
    expect(reasons(SKILL_METRICS['plan.approved'](rows, ctx))).toEqual({
      'plan-scenario:BCIN-1-web:plan': [true, 'plan status approved · 20 cases'],
      'plan-scenario:BCIN-3:plan': [null, 'plan status detailed: still in progress, not approved yet · stuck if still open on 2026-11-15'],
      'plan-scenario:BCIN-2:plan': [false, 'plan status abandoned: abandoned before approval'],
    })
  })
})

describe('escape.rate reasons', () => {
  const escape = (key, facts) => row(`escape:${key}`, 'escape', { escape: false, escapeBasis: null, feature: 'BCIN-100', aiClaimed: false, ...facts })
  const rows = [
    escape('BCIN-1', { escape: true, escapeBasis: 'label' }),
    escape('BCIN-2', { escape: true, escapeBasis: 'affected-customers' }),
    escape('BCIN-3', {}),
    row('plan-scenario:BCIN-100:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-100', folder: 'BCIN-100' }),
  ]
  it('a customer escape names its evidence; the rest did not reach a customer', () => {
    expect(reasons(SKILL_METRICS['escape.rate'](rows, ctx))).toEqual({
      'escape:BCIN-1': [true, 'customer escape: ai-escaped label · on BCIN-100'],
      'escape:BCIN-2': [true, 'customer escape: Affected Customers is set · on BCIN-100'],
      'escape:BCIN-3': [false, 'no ai-escaped label and no Affected Customers: not a customer escape · on BCIN-100'],
    })
  })
})
