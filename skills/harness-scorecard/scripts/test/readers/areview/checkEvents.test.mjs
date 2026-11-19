// hand-verdict events the hand check wrote (source.kind 'hand-check') → executor hand records for the
// calls no final hand file covers (T21 follow-up). Pure: real values, no mocks.
import { describe, expect, it } from 'vitest'
import { checkEventHands } from '../../../lib/readers/areview/checkEvents.mjs'

const REF = 'output/automation-review/registry/outcomes.jsonl'
const RUN = 'reporteditor:2026-11-19'
const KEY = (tc) => `wdio-jenkins:J:${tc}`
const ROW = (tc, date = '2026-11-19') => `pipeline-tc:areview:reporteditor:${date}:J:${tc}`
const CALLS = ['TC1_01', 'TC1_02', 'TC1_03'].map((tc) => ({ rowId: ROW(tc), caseKey: KEY(tc), reviewDate: '2026-11-19' }))
  .concat([{ rowId: ROW('TC1_04', '2026-11-17'), caseKey: KEY('TC1_04'), reviewDate: '2026-11-17' }])

const event = (tc, verdict, value = {}, over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY(tc), settles: `${RUN}:${KEY(tc)}`, event: 'hand-verdict',
  value: { verdict, when: '2026-11-19', ...value }, observedAt: '2026-11-19T03:35:37Z',
  source: { kind: 'hand-check', ref: `${RUN} hand/reporteditor_2026-11-19_wdio-jenkins_J_${tc}.json` }, ...over,
})
const lines = (...values) => values.map((value, i) => ({ n: i + 1, value }))

describe('checkEventHands', () => {
  it('an event on a call without a hand file → an executor record of the event\'s run', () => {
    const out = checkEventHands(lines(event('TC1_01', 'BLOCKED (unresolved account)')), REF, CALLS, new Set())
    expect(out.warnings).toEqual([])
    expect(out.index.get(ROW('TC1_01'))).toEqual({
      record: { caseId: `${RUN}:${KEY('TC1_01')}`, verdict: 'BLOCKED (unresolved account)', class: null, when: '2026-11-19', jira: null, siblings: [] },
      inherited: false, ref: `${REF}#L1`, n: 1, by: 'hand-check', runId: RUN,
    })
  })

  it('a call a hand file covers (own or as a sibling) is skipped: the file is the record, never counted twice', () => {
    const out = checkEventHands(lines(event('TC1_01', 'PASS'), event('TC1_02', 'BLOCKED (unresolved openUrl)')), REF, CALLS, new Set([ROW('TC1_01')]))
    expect([...out.index.keys()]).toEqual([ROW('TC1_02')])
  })

  it('person events are not the hand check\'s; other events are not hand verdicts', () => {
    const out = checkEventHands(lines(event('TC1_01', 'PASS', {}, { source: { kind: 'person', ref: 'outcome add' } }), event('TC1_02', 'PASS', {}, { event: 'jira-linked' })), REF, CALLS, new Set())
    expect(out.index.size).toBe(0)
  })

  it('an inherited sibling event keeps inherited and the representative\'s run; own beats inherited on one row', () => {
    const sibling = event('TC1_04', 'BLOCKED (unresolved openUrl)', { inherited: true, representative: `${RUN}:${KEY('TC1_02')}` }, { settles: `reporteditor:2026-11-17:${KEY('TC1_04')}` })
    expect(checkEventHands(lines(sibling), REF, CALLS, new Set()).index.get(ROW('TC1_04', '2026-11-17'))).toMatchObject({ inherited: true, runId: RUN })
    const both = lines(event('TC1_03', 'INCONCLUSIVE (no output)'), event('TC1_03', 'BLOCKED (unresolved openUrl)', { inherited: true, representative: `${RUN}:${KEY('TC1_02')}` }))
    expect(checkEventHands(both, REF, CALLS, new Set()).index.get(ROW('TC1_03'))).toMatchObject({ inherited: false, record: { verdict: 'INCONCLUSIVE (no output)' } })
  })

  it('the run comes from the source ref; without one, from the representative or the settled caseId', () => {
    const noRef = event('TC1_01', 'PASS', {}, { source: { kind: 'hand-check', ref: 'elsewhere' } })
    expect(checkEventHands(lines(noRef), REF, CALLS, new Set()).index.get(ROW('TC1_01')).runId).toBe(RUN)
  })

  it('an event naming no call is a HAND_WITHOUT_CALL warning', () => {
    const out = checkEventHands(lines(event('TC9_09', 'PASS')), REF, CALLS, new Set())
    expect(out.warnings).toEqual([{ ref: `${REF}#L1`, reason: 'HAND_WITHOUT_CALL', detail: `${RUN}:${KEY('TC9_09')}` }])
  })
})
