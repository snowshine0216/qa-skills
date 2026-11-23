// handIndex: per row, own over inherited, then the later `when`, then the later run (run number),
// then the later file ref. Pure: real values, no mocks.
import { describe, expect, it } from 'vitest'
import { handIndex } from '../../../lib/readers/areview/hands.mjs'

const KEY = (tc) => `wdio-jenkins:J:${tc}`
const ROW = (tc) => `pipeline-tc:areview:reporteditor:2026-11-21:J:${tc}`
const FIRST = 'reporteditor:2026-11-21'
const RERUN = 'reporteditor:2026-11-21-2'
const refOf = (runId, tc) => `automation-review/reporteditor/${runId.split(':')[1]}/hand/${tc}.json`

const run = (runId, verdict, { tc = 'BCIN-9446_02', when = '2026-11-21', siblings = [] } = {}) => ({
  runId,
  hands: [{ ref: refOf(runId, tc), record: { caseId: `${runId}:${KEY(tc)}`, verdict, class: null, when, jira: null, siblings } }],
})

describe('handIndex', () => {
  it('two own verdicts of one day on one row: the re-run wins, in either input order', () => {
    const first = run(FIRST, 'INCONCLUSIVE')
    const rerun = run(RERUN, 'PASS')
    for (const runs of [[first, rerun], [rerun, first]]) {
      const held = handIndex(runs).get(ROW('BCIN-9446_02'))
      expect(held.record.verdict).toBe('PASS')
      expect(held.runId).toBe(RERUN)
      expect(held.ref).toBe(refOf(RERUN, 'BCIN-9446_02'))
    }
  })

  it('a later `when` beats a later run', () => {
    const first = run(FIRST, 'PASS', { when: '2026-11-22' })
    const rerun = run(RERUN, 'INCONCLUSIVE')
    for (const runs of [[first, rerun], [rerun, first]]) {
      expect(handIndex(runs).get(ROW('BCIN-9446_02')).runId).toBe(FIRST)
    }
  })

  it('an own verdict beats an inherited one from a later run', () => {
    const first = run(FIRST, 'INCONCLUSIVE')
    const rerun = run(RERUN, 'PASS', { tc: 'BCIN-9446_01', siblings: [`${RERUN}:${KEY('BCIN-9446_02')}`] })
    for (const runs of [[first, rerun], [rerun, first]]) {
      const held = handIndex(runs).get(ROW('BCIN-9446_02'))
      expect(held.inherited).toBe(false)
      expect(held.runId).toBe(FIRST)
    }
  })

  it('same run and day: the later file ref wins', () => {
    const a = { ref: 'automation-review/reporteditor/2026-11-21/hand/a.json', record: { caseId: `${FIRST}:${KEY('T1')}`, verdict: 'FAIL SCRIPT', class: null, when: '2026-11-21', jira: null, siblings: [] } }
    const b = { ...a, ref: 'automation-review/reporteditor/2026-11-21/hand/b.json', record: { ...a.record, verdict: 'PASS' } }
    for (const hands of [[a, b], [b, a]]) {
      expect(handIndex([{ runId: FIRST, hands }]).get(ROW('T1')).ref).toBe(b.ref)
    }
  })
})
