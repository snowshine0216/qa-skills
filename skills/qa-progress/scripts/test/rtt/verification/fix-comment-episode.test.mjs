import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'

// PR #1180 review: the D5 fix comment must belong to the *current* `ai-fix-confirmation` label episode.
const adf = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const fix = (id, created, text = 'Verified fixed on build 11.6.1100.00326.') => ({ id, created, updated: created, body: adf(text) })
const label = (id, created, fromString, toString) => ({ id, created, items: [{ field: 'labels', fromString, toString }] })
const observation = (comments, history) => ({
  site: 'strategyagile.atlassian.net', sourceId: 'ai-verify-pass', observedAt: '2026-11-04T01:57:37.313Z',
  issue: { id: '42', key: 'CGWS-9808', fields: { labels: ['ai-fix-confirmation'] } },
  comments: { status: 'complete', terminalReached: true, entries: comments },
  history: { status: 'complete', terminalReached: true, entries: history },
})


it('a fix comment from a revoked earlier label episode never dates the re-added label', () => {
  const input = observation([fix('c0', '2026-10-20T10:00:00.000-0400')], [
    label('h1', '2026-10-20T10:00:05.000-0400', '', 'ai-fix-confirmation'),
    label('h2', '2026-10-22T10:00:00.000-0400', 'ai-fix-confirmation', ''),
    label('h3', '2026-10-25T10:00:00.000-0400', '', 'ai-fix-confirmation')])
  const projected = projectVerificationEvidence({ observations: [input] }).events[0]
  expect(projected).toMatchObject({ eventTime: '2026-10-25T14:00:00.000Z', trace: { kind: 'label-history', historyId: 'h3' } })
})

it('a fix comment posted just after the label add in the same episode is the clock', () => {
  const input = observation([fix('c1', '2026-10-21T20:49:28.000-0400')], [
    label('h1', '2026-10-21T20:49:20.000-0400', '', 'ai-fix-confirmation')])
  const projected = projectVerificationEvidence({ observations: [input] }).events[0]
  expect(projected).toMatchObject({ eventTime: '2026-10-22T00:49:28.000Z', eventId: 'rtt:strategyagile.atlassian.net:42:comment:c1',
    trace: { kind: 'fix-comment', commentId: 'c1', labelAdd: { historyId: 'h1' } } })
})
