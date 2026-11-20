// Every plan.coverage unit carries a reason (SPEC-data-accuracy §4.5). Pure.
import { describe, expect, it } from 'vitest'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('qa-test-plan'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'qa-test-plan', ref: 'qa-test-plan/BCIN-1/main-draft.md', hash: null, readAt: '2026-11-18T00:00:00Z' }
const scenario = (caseId, facts) => ({
  id: `plan-scenario:BCIN-1:scenario:${caseId}`, lane: 'plan-scenario', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'scenario', key: 'BCIN-1', folder: 'BCIN-1', caseId, title: `case ${caseId}`, planApproved: true, matchedBy: null, ...facts },
  corrections: [], verdictOverride: null,
})
const rows = [
  scenario('TC-01', { inDraft: true, inApproved: true, matchedBy: 'id' }),
  scenario('TC-02', { inDraft: true, inApproved: false }),
  scenario('TC-03', { inDraft: false, inApproved: true }),
  scenario('TC-04', { inDraft: true, inApproved: null, planApproved: false }),
]
const reasonsOf = (metric) => Object.fromEntries(SKILL_METRICS[metric](rows, ctx).units.map((u) => [u.rowId.split(':').at(-1), u.reason]))

describe('plan.coverage.precision reasons', () => {
  it('kept, dropped (noise) and plan not approved yet', () => {
    expect(reasonsOf('plan.coverage.precision')).toEqual({
      'TC-01': { code: 'case-kept', text: 'in the AI draft and kept in the approved plan (matched by id)' },
      'TC-02': { code: 'case-dropped', text: 'in the frozen AI draft, not in the approved plan (noise)' },
      'TC-04': { code: 'plan-not-approved', text: 'in the AI draft · plan not approved yet · stuck if still open on 2026-11-15', due: '2026-11-15' },
    })
  })
})

describe('plan.coverage.recall reasons', () => {
  it('in the draft, or added after the frozen draft (by review or a later revision)', () => {
    expect(reasonsOf('plan.coverage.recall')).toEqual({
      'TC-01': { code: 'case-in-draft', text: 'in the approved plan and the AI draft (matched by id)' },
      'TC-03': { code: 'case-added', text: 'in the approved plan, not in the frozen AI draft (added in review or a later revision)' },
    })
  })
})
