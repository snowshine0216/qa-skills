import { describe, expect, it } from 'vitest'
import { blockedResult, finalRecord, handResult, tcIdOf } from '../../lib/hand/results.mjs'

const RUN = 'synth:2026-11-18'
const ID = `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_01`
const SIB = `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_02`
const request = {
  caseId: ID, tcId: 'TC1001_01', slug: 'slug1', origin: 'run', siblings: [SIB], output: 'hand/slug1.json',
  audit: { allowedActions: ['a()'], needsPermission: [{ step: 2, action: "save('x')" }], approvedSteps: [] },
}
const output = (over = {}) => ({
  caseId: ID, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts: [], actionsPerformed: [{ step: 1, action: 'a()', target: 't' }],
  notes: 'Total wrong.', when: '2026-11-19', jira: 'BCIN-10526', ...over,
})
const VALID = { ok: true, errors: [] }

describe('tcIdOf', () => {
  it('reads the TC id of a caseId', () => {
    expect(tcIdOf(SIB)).toBe('TC1001_02')
  })
})

describe('handResult', () => {
  it('keeps a valid, in-scope verdict with its class and jira', () => {
    const r = handResult({ request, output: output(), validation: VALID, today: '2026-11-20' })
    expect(r).toMatchObject({
      caseId: ID, tcId: 'TC1001_01', slug: 'slug1', origin: 'run', status: 'checked', verdict: 'FAIL PRODUCT', class: 'PRODUCT',
      when: '2026-11-19', jira: 'BCIN-10526', agentVerdict: 'FAIL PRODUCT', violations: [], errors: [], notes: 'Total wrong.',
      siblings: [{ caseId: SIB, tcId: 'TC1001_02' }],
    })
  })

  it('voids a scope violation: INCONCLUSIVE (scope violation), no class, no jira', () => {
    const share = { step: 2, action: "share('x')", target: 'Share' }
    const r = handResult({ request, output: output({ actionsPerformed: [share] }), validation: VALID, today: '2026-11-20' })
    expect(r).toMatchObject({ status: 'scope-violation', verdict: 'INCONCLUSIVE (scope violation)', class: null, jira: null, agentVerdict: 'FAIL PRODUCT', violations: [share], when: '2026-11-19' })
  })

  it('an invalid output is INCONCLUSIVE (invalid output: <first error>), dated today, plain words only', () => {
    const r = handResult({ request, output: { caseId: ID }, validation: { ok: false, errors: ['attempts[0].screenshot: <x>|y.png does not exist', 'b'] }, today: '2026-11-20' })
    expect(r).toMatchObject({ status: 'invalid-output', verdict: 'INCONCLUSIVE (invalid output: attempts[0].screenshot: x y.png does not exist)', class: null, jira: null, when: '2026-11-20', errors: ['attempts[0].screenshot: <x>|y.png does not exist', 'b'] })
  })

  it('keeps the unresolved fields a check was dispatched with (owner decision B); none by default', () => {
    expect(handResult({ request: { ...request, unresolved: ['openUrl'] }, output: output(), validation: VALID, today: '2026-11-20' }).unresolved).toEqual(['openUrl'])
    expect(handResult({ request, output: output(), validation: VALID, today: '2026-11-20' }).unresolved).toBeUndefined()
  })

  it('no output (finalize) is INCONCLUSIVE (no output)', () => {
    expect(handResult({ request, output: null, validation: null, today: '2026-11-20' })).toMatchObject({ status: 'no-output', verdict: 'INCONCLUSIVE (no output)', when: '2026-11-20', agentVerdict: null })
  })
})

describe('blockedResult', () => {
  it('records the immediate BLOCKED (unresolved <field>) of a selection entry', () => {
    const entry = { caseId: ID, tcId: 'TC1001_01', slug: 'slug1', origin: 'run', siblings: [SIB], verdict: 'BLOCKED (unresolved openUrl)' }
    expect(blockedResult(entry, '2026-11-20')).toMatchObject({ status: 'unresolved', verdict: 'BLOCKED (unresolved openUrl)', when: '2026-11-20', class: null, jira: null, siblings: [{ caseId: SIB, tcId: 'TC1001_02' }] })
  })
})

describe('finalRecord', () => {
  it('is what hand/<slug>.json holds after resume: the final verdict history reads, plus the agent fields', () => {
    const r = handResult({ request, output: output({ actionsPerformed: [{ step: 2, action: "share('x')", target: 'Share' }] }), validation: VALID, today: '2026-11-20' })
    const rec = finalRecord(r, output())
    expect(rec).toMatchObject({ caseId: ID, verdict: 'INCONCLUSIVE (scope violation)', class: null, when: '2026-11-19', jira: null, agentVerdict: 'FAIL PRODUCT', status: 'scope-violation', attempts: [], notes: 'Total wrong.' })
    expect(rec.siblings).toEqual([SIB])
  })

  // #1267: the CLI is the clock; the record carries its attempt times and says where they come from.
  it('carries the CLI attempt times (timesFrom evidence-mtime) in place of the agent\'s', () => {
    const attempts = [{ n: 1, outcome: 'not-expected', observation: 'wrong', screenshot: 'a.png', startedAt: 'approximately 06:35' }]
    const times = { 1: { startedAt: '2026-11-24T06:30:05Z', endedAt: '2026-11-24T06:34:10Z' } }
    const r = handResult({ request, output: output({ attempts }), validation: VALID, today: '2026-11-20' })
    const rec = finalRecord(r, output({ attempts }), times)
    expect(rec.attempts).toEqual([{ n: 1, outcome: 'not-expected', observation: 'wrong', screenshot: 'a.png', ...times[1] }])
    expect(rec.timesFrom).toBe('evidence-mtime')
  })

  it('without CLI times: no timesFrom and no agent times', () => {
    const attempts = [{ n: 1, outcome: 'expected', startedAt: 'guess', endedAt: 'guess' }]
    const rec = finalRecord(handResult({ request, output: output({ attempts }), validation: VALID, today: '2026-11-20' }), output({ attempts }))
    expect(rec.attempts).toEqual([{ n: 1, outcome: 'expected' }])
    expect(rec).not.toHaveProperty('timesFrom')
  })
})
