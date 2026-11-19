// Moved from skills/automation-review/scripts/test/runstate/history.test.mjs (import path only).
import { describe, expect, it } from 'vitest';
import { handFromFile } from '../handResult.mjs';

describe('hand files written by hand-resume (T18)', () => {
  it('handFromFile accepts an earlier run\'s caseId of the same profile (an earlier open call checked in this run)', () => {
    const earlier = 'reporteditor:2026-11-15:wdio-jenkins:Menubar:TC85654'
    const out = handFromFile('reporteditor:2026-11-18', { kind: 'HandResult', caseId: earlier, verdict: 'PASS', when: '2026-11-19' })
    expect(out).toEqual({ caseKey: 'wdio-jenkins:Menubar:TC85654', hand: expect.objectContaining({ verdict: 'PASS', caseId: earlier, runId: 'reporteditor:2026-11-18', source: 'hand-file' }) })
    expect(handFromFile('reporteditor:2026-11-18', { kind: 'HandResult', caseId: 'afternoon:2026-11-15:wdio-jenkins:Menubar:TC85654', verdict: 'PASS', when: '2026-11-19' })).toEqual({ error: 'caseId is not of this profile' })
  })

  it('handFromFile accepts only a final record (kind HandResult), never the agent\'s own output', () => {
    const earlier = 'reporteditor:2026-11-15:wdio-jenkins:Menubar:TC85654'
    expect(handFromFile('reporteditor:2026-11-18', { caseId: earlier, verdict: 'PASS', when: '2026-11-19' })).toEqual({ error: 'not a final HandResult record' })
  })
})
