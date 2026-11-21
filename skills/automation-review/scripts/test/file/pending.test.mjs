// The pending marker of run.sh file (security L10), the pure parts.
import { describe, expect, it } from 'vitest'
import { pendingPath, unsettledAttempt, unsettledReason } from '../../lib/file/pending.mjs'

const marker = { at: '2026-11-19T06:30:00Z', approval: '2026-11-19T06:00:00Z', action: 'comment', key: 'BCIN-99' }
const approval = (approvedAt) => ({ approvedAt })

describe('unsettledAttempt', () => {
  it.each([
    ['no marker', { marker: null, approval: approval('2026-11-19T06:00:00Z'), result: null }, false],
    ['a marker of the same approval, no result', { marker, approval: approval('2026-11-19T06:00:00Z'), result: null }, true],
    ['a result older than the marker', { marker, approval: approval('2026-11-19T06:00:00Z'), result: { at: '2026-11-19T06:10:00Z' } }, true],
    ['a result at the marker time settles it', { marker, approval: approval('2026-11-19T06:00:00Z'), result: { at: '2026-11-19T06:30:00Z' } }, false],
    ['an approval after the marker (the owner checked) lets the attempt go', { marker, approval: approval('2026-11-19T08:00:00Z'), result: null }, false],
    ['a marker without a time never blocks', { marker: { action: 'create' }, approval: approval('2026-11-19T06:00:00Z'), result: null }, false],
  ])('%s → %s', (_, input, expected) => expect(unsettledAttempt(input)).toBe(expected))
})

describe('unsettledReason', () => {
  it('names the ticket to check for a comment, the project and TC for a create', () => {
    expect(unsettledReason(marker, { project: 'BCIN', tcId: 'TC1' })).toBe('an earlier attempt (2026-11-19T06:30:00Z) may have commented on BCIN-99 and left no result: check BCIN-99 for the evidence comment, then approve again to retry')
    expect(unsettledReason({ at: 'T', action: 'create' }, { project: 'BCIN', tcId: 'TC1' })).toBe('an earlier attempt (T) may have created a ticket in BCIN and left no result: search BCIN for TC1 (label ai-discovered), then approve again to retry')
  })

  it('lives next to the ticket and result files', () => {
    expect(pendingPath('reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654')).toMatch(/^handoff\/jira\/.+\.attempt\.json$/)
  })
})
