import { describe, expect, it } from 'vitest'
import { fileHeldOf, fileReadyOf } from '../../lib/file/ready.mjs'

const kase = (runId, tc, state, evidence = 'hand/x/REPRO.md') => ({
  caseId: `${runId}:wdio-jenkins:J:${tc}`, caseKey: `wdio-jenkins:J:${tc}`, tcId: tc, indicators: { ticket: { state }, evidence },
})
const run = (date, cases) => ({ runId: `afternoon:${date}`, runDir: `/d/afternoon/${date}`, reviewDate: date, cases: cases(`afternoon:${date}`) })

describe('fileReadyOf: approved tickets across the last 30 days, newest run first', () => {
  it('lists the approved cases with what session C needs', () => {
    const runs = [run('2026-11-19', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'awaiting-approval'), kase(id, 'TC3', 'filed')])]
    expect(fileReadyOf(runs, '2026-11-20')).toEqual([
      { runId: 'afternoon:2026-11-19', runDir: '/d/afternoon/2026-11-19', caseId: 'afternoon:2026-11-19:wdio-jenkins:J:TC1', tcId: 'TC1', evidence: 'hand/x/REPRO.md' },
    ])
  })

  it('keeps runs reviewed 0..30 days before today only', () => {
    const runs = [run('2026-11-20', (id) => [kase(id, 'TC1', 'approved')]), run('2026-10-21', (id) => [kase(id, 'TC2', 'approved')]), run('2026-10-20', (id) => [kase(id, 'TC3', 'approved')])]
    expect(fileReadyOf(runs, '2026-11-20').map((e) => e.tcId)).toEqual(['TC1', 'TC2'])
  })

  it('one entry per TC: the newest run that holds the hand evidence, else the newest', () => {
    const runs = [
      run('2026-11-19', (id) => [kase(id, 'TC1', 'approved', null), kase(id, 'TC2', 'approved', null)]),
      run('2026-11-17', (id) => [kase(id, 'TC1', 'approved')]),
      run('2026-11-16', (id) => [kase(id, 'TC2', 'approved', null)]),
    ]
    expect(fileReadyOf(runs, '2026-11-20').map((e) => e.caseId)).toEqual(['afternoon:2026-11-19:wdio-jenkins:J:TC2', 'afternoon:2026-11-17:wdio-jenkins:J:TC1'])
  })

  it('the newest run decides a TC: a later run that says failed (or filed) drops it, even if an older run says approved', () => {
    const runs = [run('2026-11-19', (id) => [kase(id, 'TC1', 'failed'), kase(id, 'TC2', 'filed')]), run('2026-11-17', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'approved')])]
    expect(fileReadyOf(runs, '2026-11-20')).toEqual([])
  })

  it('nothing approved → []', () => {
    expect(fileReadyOf([], '2026-11-20')).toEqual([])
  })
})

// Checkpoint F O1: the newest run still decides (SPEC-actions amendment, reviewer #1), but an approval that a later
// run's reclassification hides is never dropped silently: schedule due lists it under fileHeld.
describe('fileHeldOf: approved filings a later run holds back', () => {
  it('a newer run that says not-needed or pending-hand while an older run says approved → held, naming both runs', () => {
    const runs = [
      run('2026-11-19', (id) => [kase(id, 'TC1', 'not-needed'), kase(id, 'TC2', 'pending-hand')]),
      run('2026-11-17', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'approved')]),
    ]
    expect(fileHeldOf(runs, '2026-11-20')).toEqual([
      { caseId: 'afternoon:2026-11-17:wdio-jenkins:J:TC1', tcId: 'TC1', runId: 'afternoon:2026-11-17', newestRunId: 'afternoon:2026-11-19', newestState: 'not-needed' },
      { caseId: 'afternoon:2026-11-17:wdio-jenkins:J:TC2', tcId: 'TC2', runId: 'afternoon:2026-11-17', newestRunId: 'afternoon:2026-11-19', newestState: 'pending-hand' },
    ])
    expect(fileReadyOf(runs, '2026-11-20')).toEqual([])
  })

  it('a newer failed / filed / linked state is the last word, not held; an approved newest run is ready, not held', () => {
    const runs = [
      run('2026-11-19', (id) => [kase(id, 'TC1', 'failed'), kase(id, 'TC2', 'filed'), kase(id, 'TC3', 'approved')]),
      run('2026-11-17', (id) => [kase(id, 'TC1', 'approved'), kase(id, 'TC2', 'approved'), kase(id, 'TC3', 'approved')]),
    ]
    expect(fileHeldOf(runs, '2026-11-20')).toEqual([])
  })

  it('older than 30 days is outside the window', () => {
    const runs = [run('2026-11-19', (id) => [kase(id, 'TC1', 'not-needed')]), run('2026-10-19', (id) => [kase(id, 'TC1', 'approved')])]
    expect(fileHeldOf(runs, '2026-11-20')).toEqual([])
  })
})
