// fixReadyOf (SPEC-actions F5 "Candidates"): approved fixes across the last 30 days, oldest approval first,
// one per TC, at most maxPerRun.
import { describe, expect, it } from 'vitest'
import { fixReadyOf } from '../../lib/fix/ready.mjs'

const approval = (caseId, approvedAt) => ({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId, for: 'fix', note: 'n', approvedAt, by: 'owner' })
const kase = (runId, tc, state) => ({ caseId: `${runId}:wdio-jenkins:J:${tc}`, caseKey: `wdio-jenkins:J:${tc}`, tcId: tc, job: 'J', indicators: { fix: { state } } })
const run = (date, cases, approvals = []) => ({ runId: `afternoon:${date}`, runDir: `/d/afternoon/${date}`, reviewDate: date, cases: cases(`afternoon:${date}`), approvals })

describe('fixReadyOf', () => {
  it('lists the approved fixes with their approval time, oldest approval first', () => {
    const approvals = [approval('afternoon:2026-11-19:wdio-jenkins:J:TC1', '2026-11-19T10:00:00Z'), approval('afternoon:2026-11-19:wdio-jenkins:J:TC3', '2026-11-19T08:00:00Z')]
    const runs = [run('2026-11-19', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'awaiting-approval'), kase(id, 'TC3', 'approved'), kase(id, 'TC4', 'draft-pr')], approvals)]
    expect(fixReadyOf(runs, '2026-11-20', 3)).toEqual([
      { runId: 'afternoon:2026-11-19', runDir: '/d/afternoon/2026-11-19', caseId: 'afternoon:2026-11-19:wdio-jenkins:J:TC3', tcId: 'TC3', job: 'J', approvedAt: '2026-11-19T08:00:00Z' },
      { runId: 'afternoon:2026-11-19', runDir: '/d/afternoon/2026-11-19', caseId: 'afternoon:2026-11-19:wdio-jenkins:J:TC1', tcId: 'TC1', job: 'J', approvedAt: '2026-11-19T10:00:00Z' },
    ])
  })

  it('caps at maxPerRun', () => {
    const ids = ['TC1', 'TC2', 'TC3', 'TC4']
    const approvals = ids.map((tc, i) => approval(`afternoon:2026-11-19:wdio-jenkins:J:${tc}`, `2026-11-19T0${i}:00:00Z`))
    const runs = [run('2026-11-19', (id) => ids.map((tc) => kase(id, tc, 'approved')), approvals)]
    expect(fixReadyOf(runs, '2026-11-20', 3).map((e) => e.tcId)).toEqual(['TC1', 'TC2', 'TC3'])
  })

  it('one entry per TC: the run the owner approved on, else the newest; runs older than 30 days are out', () => {
    const approvals = [approval('afternoon:2026-11-17:wdio-jenkins:J:TC1', '2026-11-17T09:00:00Z')]
    const runs = [
      run('2026-11-19', (id) => [kase(id, 'TC1', 'approved')], approvals),
      run('2026-11-17', (id) => [kase(id, 'TC1', 'approved')], approvals),
      run('2026-10-20', (id) => [kase(id, 'TC9', 'approved')], [approval('afternoon:2026-10-20:wdio-jenkins:J:TC9', '2026-10-20T09:00:00Z')]),
    ]
    expect(fixReadyOf(runs, '2026-11-20', 3).map((e) => e.caseId)).toEqual(['afternoon:2026-11-17:wdio-jenkins:J:TC1'])
  })

  it('the newest run decides a TC: a later run that says failed / proposal-only drops it', () => {
    const approvals = [approval('afternoon:2026-11-17:wdio-jenkins:J:TC1', '2026-11-17T09:00:00Z'), approval('afternoon:2026-11-17:wdio-jenkins:J:TC2', '2026-11-17T09:00:00Z')]
    const runs = [
      run('2026-11-19', (id) => [kase(id, 'TC1', 'failed'), kase(id, 'TC2', 'proposal-only')], approvals),
      run('2026-11-17', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'approved')], approvals),
    ]
    expect(fixReadyOf(runs, '2026-11-20', 3)).toEqual([])
  })

  it('nothing approved → []', () => {
    expect(fixReadyOf([], '2026-11-20', 3)).toEqual([])
  })
})
