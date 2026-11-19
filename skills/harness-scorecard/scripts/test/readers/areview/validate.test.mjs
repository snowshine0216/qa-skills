// Contract checks of the areview reader. Pure: the golden example run, no mocks.
import { describe, expect, it } from 'vitest'
import { checkHand, checkLine, checkStamp, checkSummary, publicCase } from '../../../lib/readers/areview/validate.mjs'
import { loadCase, loadSummary } from '../../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'
import { CASE, RUN, handRecord, stamp } from './fixtureRoot.mjs'

describe('checkSummary', () => {
  it('accepts the example summary for its own run folder', () => {
    expect(checkSummary(loadSummary(), RUN).summary.runId).toBe(RUN)
  })

  it('refuses a summary sitting in another run folder', () => {
    expect(checkSummary(loadSummary(), 'afternoon:2026-11-21')).toEqual({ error: 'runId: afternoon:2026-11-20 is not the run folder afternoon:2026-11-21' })
  })
})

describe('publicCase', () => {
  it('returns the public case (secrets redacted) and the unresolved field names, never values', () => {
    const raw = loadCase('ReportEditor_WDIO#job')
    const { kase, unresolved } = publicCase(raw, raw.caseId)
    expect(kase.account.password).toEqual({ redacted: true })
    expect(unresolved).toContain('account.password')
    expect(JSON.stringify(publicCase(loadCase('TC99187_04'), CASE.prod))).not.toContain('dummy-pass')
  })

  it('refuses a case file that belongs to another summary entry', () => {
    expect(publicCase(loadCase('TC99187_04'), CASE.script).error).toMatch(/^caseId: /)
  })
})

describe('checkHand', () => {
  it('keeps only the facts the reader uses', () => {
    expect(checkHand(handRecord(CASE.prod, 'PASS', { notes: 'saw it', siblings: [CASE.script] }), RUN)).toEqual({
      record: { caseId: CASE.prod, verdict: 'PASS', class: null, when: '2026-11-21', jira: null, siblings: [CASE.script] },
    })
  })

  it('refuses a record of another profile and sibling lists that are not caseIds', () => {
    expect(checkHand(handRecord(CASE.prod, 'PASS'), 'reporteditor:2026-11-20').error).toMatch(/profile/)
    expect(checkHand(handRecord(CASE.prod, 'PASS', { siblings: [{ caseId: CASE.script }] }), RUN)).toEqual({ error: 'siblings: must be a list of caseIds' })
  })
})

describe('checkStamp and checkLine', () => {
  it('a stamp passes with plain values only', () => {
    expect(checkStamp(stamp('automation-review', 'abc')).session).toMatchObject({ skill: 'automation-review', sessionId: 'abc' })
    expect(checkStamp({ ...stamp('automation-review', 'abc'), sessionId: 'a b' })).toEqual({ error: 'SESSION_ID' })
  })

  it('outcome, approval and (since T21) schedule-log lines validate', () => {
    expect(checkLine('outcome', { kind: 'Outcome' }).error).toEqual(expect.any(String))
    expect(checkLine('approval', { kind: 'Approval' }).error).toEqual(expect.any(String))
    expect(checkLine('schedule', { slot: 'x' }).error).toMatch(/^slot:/)
    const line = { slot: '2026-11-20T05:30:00Z', profile: 'afternoon', runId: null, session: null, startedAt: '2026-11-20T05:30:01Z', endedAt: '2026-11-20T05:30:01Z', state: 'skipped', exitCode: 0, reason: 'not-due' }
    expect(checkLine('schedule', line)).toEqual({ value: line })
  })
})
