// The customer-escape population as a Jira filter (SPEC-unit-details §2.2, owner 2026-11-18: a JQL,
// not a key list). Pure.
import { describe, expect, it } from 'vitest'
import { escapeJql, testedFeatures } from '../../lib/ui/escapeJql.mjs'

const row = (id, lane, facts) => ({ id, lane, date: '2026-11-01', facts })

describe('testedFeatures', () => {
  it('the feature keys qa-test-plan or qa-test-run worked on, once each, in key order; unsafe keys dropped', () => {
    const rows = [
      row('plan-scenario:BCIN-1140-web:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-1140' }),
      row('plan-scenario:BCIN-1140:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-1140' }),
      row('plan-scenario:BCIN-152:scenario:TC-01', 'plan-scenario', { kind: 'scenario', key: 'BCIN-999' }),
      row('run-finding:BCIN-6386:r1:run', 'run-finding', { kind: 'run', planKey: 'BCIN-6386' }),
      row('run-finding:x:r1:run', 'run-finding', { kind: 'run', planKey: 'BCIN-1") OR (1=1' }),
      row('plan-scenario:BCVE-11350:plan', 'plan-scenario', { kind: 'plan', key: 'BCVE-11350' }),
    ]
    expect(testedFeatures(rows)).toEqual(['BCIN-1140', 'BCIN-6386', 'BCVE-11350'])
  })

  it('with feature rows read from Jira, only features Jira knows (linkedIssues fails the whole query on a missing issue)', () => {
    const rows = [
      row('plan-scenario:BCIN-1140:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-1140' }),
      row('plan-scenario:PILOT-1106:plan', 'plan-scenario', { kind: 'plan', key: 'PILOT-1106' }),
      row('feature:BCIN-1140', 'feature', { key: 'BCIN-1140', summary: 'x' }),
    ]
    expect(testedFeatures(rows)).toEqual(['BCIN-1140'])
  })
})

describe('escapeJql', () => {
  it('defects created on or after the cutoff, parented by or linked to a tested feature', () => {
    expect(escapeJql(['BCIN-1140', 'BCIN-6386'], '2026-10-01')).toBe(
      'issuetype = Defect AND created >= "2026-10-01" AND (parent in (BCIN-1140, BCIN-6386) OR issue in linkedIssues("BCIN-1140") OR issue in linkedIssues("BCIN-6386")) ORDER BY created DESC',
    )
  })
  it('no tested feature, or a bad cutoff: null', () => {
    expect(escapeJql([], '2026-10-01')).toBeNull()
    expect(escapeJql(['BCIN-1'], '2026-10-01"')).toBeNull()
  })
})
