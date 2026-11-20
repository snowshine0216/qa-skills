import { describe, expect, it } from 'vitest'
import { readyBlock } from '../../lib/file/readyPrompt.mjs'

const entry = (over = {}) => ({ runId: 'afternoon:2026-11-18', runDir: '/d/afternoon/2026-11-18', caseId: 'afternoon:2026-11-18:wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', evidence: 'hand/h1/REPRO.md', ...over })

describe('readyBlock: the ready cases in the session C prompt', () => {
  it('one numbered item per case: packet, evidence, ticket file; no command (the scheduler files after the session)', () => {
    const text = readyBlock([entry()], (id) => `s-${id.split(':').at(-1)}`)
    expect(text).toBe([
      '1. `afternoon:2026-11-18:wdio-jenkins:Menubar:TC85654` (TC85654), run folder `/d/afternoon/2026-11-18`',
      '   - jira packet: `/d/afternoon/2026-11-18/handoff/jira/s-TC85654.json` (only when the run handed it off; a hand check after the handoff leaves none)',
      '   - hand result: `/d/afternoon/2026-11-18/hand/h1.json`; evidence: `/d/afternoon/2026-11-18/hand/h1/REPRO.md` and the `attempt-<n>.json` step logs and `attempt-<n>.png` screenshots in the same folder',
      '   - the case in `/d/afternoon/2026-11-18/review-summary.json` (public: its steps, expected and actual)',
      '   - ticket file to write: `/d/afternoon/2026-11-18/handoff/jira/s-TC85654.ticket.json`',
    ].join('\n'))
    expect(text).not.toMatch(/run\.sh/)
  })

  it('a case without hand evidence says so', () => {
    expect(readyBlock([entry({ evidence: null })], () => 's')).toContain('hand evidence: none in this run')
  })

  it('nothing ready', () => {
    expect(readyBlock([], () => 's')).toBe('Ready cases: none.')
  })
})
