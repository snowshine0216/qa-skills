// Plans that will never be approved leave the plan rates (SPEC-no-silent-pending §4.3). Pure.
import { describe, expect, it } from 'vitest'
import { SKILL_METRICS } from '../../lib/metrics/skills.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('qa-test-plan'), asOf: '2026-11-20', includeUnits: true }
const source = { kind: 'qa-test-plan', ref: 'qa-test-plan/x', hash: null, readAt: '2026-11-20T00:00:00Z' }
const base = (id, date, facts) => ({ id, lane: 'plan-scenario', date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
const plan = (folder, key, date, status, statusRaw = status, extra = {}) =>
  base(`plan-scenario:${folder}:plan`, date, { kind: 'plan', key, folder, status, statusRaw, caseCount: 2, ...extra })
const draftCase = (folder, key, date, caseId, planApproved) =>
  base(`plan-scenario:${folder}:scenario:${caseId}`, date, { kind: 'scenario', key, folder, caseId, title: caseId, inDraft: true, inApproved: planApproved ? true : null, planApproved, matchedBy: null })

const rows = [
  plan('BCIN-9416', 'BCIN-9416', '2026-10-25', 'approved'),
  draftCase('BCIN-9416', 'BCIN-9416', '2026-10-25', 'TC-01', true),
  plan('blind-BCIN-9416-20261020', 'BCIN-9416', '2026-10-20', 'active', 'skeleton-approved'),
  draftCase('blind-BCIN-9416-20261020', 'BCIN-9416', '2026-10-20', 'TC-01', false),
  plan('BCIN-1140', 'BCIN-1140', '2026-11-07', 'active', 'detailed'),
  draftCase('BCIN-1140', 'BCIN-1140', '2026-11-07', 'TC-01', false),
  plan('BCIN-1140-web', 'BCIN-1140', '2026-11-07', 'approved'),
  plan('BCIN-7', 'BCIN-7', '2026-11-01', 'abandoned', 'superseded', { supersededBy: 'BCIN-7-ios' }),
  draftCase('BCIN-7', 'BCIN-7', '2026-11-01', 'TC-01', false),
  plan('BCIN-8', 'BCIN-8', '2026-11-01', 'abandoned', 'abandoned'),
  draftCase('BCIN-8', 'BCIN-8', '2026-11-01', 'TC-01', false),
  plan('BCIN-5', 'BCIN-5', '2026-11-10', 'active', 'detailed'),
  draftCase('BCIN-5', 'BCIN-5', '2026-11-10', 'TC-01', false),
  plan('BCIN-6', 'BCIN-6', '2026-11-10', 'active', 'skeleton'),
  plan('BCIN-6-old', 'BCIN-6', '2026-11-12', 'approved'),
]
const byFolder = (units) => Object.fromEntries(units.map((u) => [u.rowId.split(':')[1], u.reason]))

describe('plan.coverage.precision leaves out plans that will never be approved', () => {
  const result = SKILL_METRICS['plan.coverage.precision'](rows, ctx)

  it('keeps approved and still-open plans as units', () => {
    expect(byFolder(result.units)).toEqual({
      'BCIN-9416': { code: 'case-kept', text: 'in the AI draft and kept in the approved plan' },
      'BCIN-5': { code: 'plan-not-approved', text: 'in the AI draft · plan not approved yet · stuck if still open on 2026-11-24', due: '2026-11-24' },
    })
  })

  it('lists experiment, superseded and abandoned plans as left out, each with why', () => {
    expect(byFolder(result.leftOut)).toEqual({
      'blind-BCIN-9416-20261020': { code: 'plan-experiment', text: 'blind-BCIN-9416-20261020 is not a feature folder (an experiment), so the plan is not scored' },
      'BCIN-1140': { code: 'plan-superseded', text: 'plan status detailed, superseded by BCIN-1140-web (approved), so the plan is not scored' },
      'BCIN-7': { code: 'plan-superseded', text: 'plan status superseded, superseded by BCIN-7-ios, so the plan is not scored' },
      'BCIN-8': { code: 'plan-abandoned', text: 'plan status abandoned: stopped before approval, so the plan is not scored' },
    })
  })
})

describe('plan.approved leaves out experiments and superseded plans; abandoned stays a miss', () => {
  const result = SKILL_METRICS['plan.approved'](rows, ctx)
  const outcome = Object.fromEntries(result.units.map((u) => [u.rowId.split(':')[1], u.hit]))

  it('counts approved, open and abandoned plans', () => {
    expect(outcome).toEqual({ 'BCIN-9416': true, 'BCIN-1140-web': true, 'BCIN-8': false, 'BCIN-5': null, 'BCIN-6-old': true })
  })

  it('leaves out the experiment folder and the plans an approved plan replaced', () => {
    expect(Object.keys(byFolder(result.leftOut)).sort()).toEqual(['BCIN-1140', 'BCIN-6', 'BCIN-7', 'blind-BCIN-9416-20261020'])
  })
})

describe('plan closure edges (review 2026-11-20)', () => {
  const closedCodes = (rs) => Object.fromEntries(SKILL_METRICS['plan.approved'](rs, ctx).leftOut.map((u) => [u.rowId.split(':')[1], u.reason.code]))
  const outcomes = (rs) => Object.fromEntries(SKILL_METRICS['plan.approved'](rs, ctx).units.map((u) => [u.rowId.split(':')[1], u.hit]))

  it('a platform sibling still in progress is not superseded by an approved sibling', () => {
    const rs = [plan('BCIN-1140-web', 'BCIN-1140', '2026-11-07', 'approved'), plan('BCIN-1140-ios', 'BCIN-1140', '2026-11-07', 'active', 'skeleton')]
    expect(outcomes(rs)).toEqual({ 'BCIN-1140-web': true, 'BCIN-1140-ios': null })
  })

  it('an approved experiment folder never supersedes the feature plan', () => {
    const rs = [plan('blind-BCIN-1140-20261105', 'BCIN-1140', '2026-11-08', 'approved'), plan('BCIN-1140', 'BCIN-1140', '2026-11-07', 'active', 'detailed')]
    expect(outcomes(rs)).toMatchObject({ 'BCIN-1140': null, 'blind-BCIN-1140-20261105': true })
  })

  it('an explicit abandoned status stays abandoned (a miss) even when a later plan is approved', () => {
    const rs = [plan('BCIN-9', 'BCIN-9', '2026-11-01', 'abandoned', 'abandoned'), plan('BCIN-9-web', 'BCIN-9', '2026-11-05', 'approved')]
    expect(outcomes(rs)).toEqual({ 'BCIN-9': false, 'BCIN-9-web': true })
  })

  it('a legacy superseded status with no "Superseded by" line names "a later plan"', () => {
    const rs = [plan('BCIN-4', 'BCIN-4', '2026-11-01', 'abandoned', 'superseded')]
    expect(SKILL_METRICS['plan.approved'](rs, ctx).leftOut[0].reason.text).toBe('plan status superseded, superseded by a later plan, so the plan is not scored')
    expect(closedCodes(rs)).toEqual({ 'BCIN-4': 'plan-superseded' })
  })

  it('an approved plan in a non-feature folder counts like any approved plan', () => {
    expect(outcomes([plan('pilot-run', null, '2026-11-01', 'approved')])).toEqual({ 'pilot-run': true })
  })
})

describe('an open plan is stale 14 days after its date (SPEC-no-silent-pending §3)', () => {
  it('plan-not-approved and active name the day they are flagged', () => {
    const rs = [plan('BCIN-5', 'BCIN-5', '2026-11-10', 'active', 'detailed'), draftCase('BCIN-5', 'BCIN-5', '2026-11-10', 'TC-01', false)]
    expect(SKILL_METRICS['plan.coverage.precision'](rs, ctx).units[0].reason).toEqual({ code: 'plan-not-approved', text: 'in the AI draft · plan not approved yet · stuck if still open on 2026-11-24', due: '2026-11-24' })
    expect(SKILL_METRICS['plan.approved'](rs, ctx).units[0].reason).toEqual({ code: 'active', text: 'plan status detailed: still in progress, not approved yet · stuck if still open on 2026-11-24', due: '2026-11-24' })
  })
})
