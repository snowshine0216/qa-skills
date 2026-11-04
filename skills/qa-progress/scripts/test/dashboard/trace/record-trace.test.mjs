import { describe, expect, it } from 'vitest'
import { rttRecordTrace } from '../../../lib/dashboard/trace/record-trace.mjs'

const SITE = 'synthetic.atlassian.net'
const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = (...lines) => ({ type: 'doc', content: lines.map(paragraph) })
const comment = (id, created, ...lines) => ({ id, created, updated: created, body: doc(...lines) })
const labels = (id, created, fromString, toString) => ({ id, created, items: [{ field: 'labels', fromString, toString }] })
const observation = (overrides = {}) => ({ site: SITE, sourceId: 'ai-verify-pass', observedAt: '2026-10-28T00:00:00Z',
  issue: { id: '477687', key: 'SYN-1', self: `https://${SITE}/rest/api/3/issue/477687`,
    fields: { labels: ['ai-fix-confirmation'], status: { name: 'Done' } } },
  comments: { status: 'complete', terminalReached: true, entries: [
    comment('100', '2026-10-26T10:00:00.000-0400', 'Please review this regression.'),
    comment('101', '2026-10-26T20:55:02.051-0400', 'Hi team — validation completed.', 'Result: Verified fixed on build 0700.')] },
  history: { status: 'complete', terminalReached: true, entries: [
    { id: '900', created: '2026-10-22T05:56:20.962-0400', items: [{ field: 'Fix Version', fromString: null, toString: '26.12' }] },
    labels('901', '2026-10-26T20:55:22.073-0400', '', 'ai-fix-confirmation')] },
  ...overrides })
const evidence = (...observations) => ({ observations, sources: [{ sourceId: 'ai-verify-pass', query: 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC' }] })
const ref = { sourceId: 'jira-rtt:abc', path: 'output/x.json', sha256: 'abc' }

describe('rttRecordTrace', () => {
  it('shows the issue link, the fix comment chosen as the clock with its matched line, and the label-add entry', () => {
    const trace = rttRecordTrace({ evidence: evidence(observation()), eventId: `rtt:${SITE}:477687:comment:101`, evidenceRef: ref })
    expect(trace).toMatchObject({ schema: 'qa-progress-record-trace/v1', found: true, eventId: `rtt:${SITE}:477687:comment:101`,
      evidence: ref,
      issue: { id: '477687', key: 'SYN-1', url: `https://${SITE}/browse/SYN-1`, status: 'Done', labels: ['ai-fix-confirmation'] },
      decision: { rule: 'fix-comment', fixComments: 1, verifyComments: 0 },
      outcome: { value: 'pass', from: 'label', label: 'ai-fix-confirmation' },
      read: { comments: { status: 'complete', terminalReached: true, count: 2 }, history: { status: 'complete', terminalReached: true, count: 2 } } })
    expect(trace.clock).toEqual({ kind: 'comment', id: '101', created: '2026-10-26T20:55:02.051-0400' })
    expect(trace.comment).toEqual({ id: '101', created: '2026-10-26T20:55:02.051-0400', updated: '2026-10-26T20:55:02.051-0400', edited: false,
      text: 'Hi team — validation completed.\nResult: Verified fixed on build 0700.', matchedLine: 'Result: Verified fixed on build 0700.', truncated: false })
    expect(trace.labelChanges).toEqual([{ id: '901', created: '2026-10-26T20:55:22.073-0400', added: ['ai-fix-confirmation'], removed: [], clock: false }])
  })

  it('names the JQL whose result listed the issue, so it can be re-run in Jira', () => {
    const trace = rttRecordTrace({ evidence: evidence(observation()), eventId: `rtt:${SITE}:477687:comment:101`, evidenceRef: ref })
    expect(trace.query).toEqual({ sourceId: 'ai-verify-pass', jql: 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC' })
  })

  it('names the changelog entry as the clock when the event is timed by the label add', () => {
    const trace = rttRecordTrace({ evidence: evidence(observation()), eventId: `rtt:${SITE}:477687:label-history:901`, evidenceRef: ref })
    expect(trace.decision.rule).toBe('label-history')
    expect(trace.clock).toEqual({ kind: 'changelog', id: '901', created: '2026-10-26T20:55:22.073-0400' })
    expect(trace.comment).toBeNull()
    expect(trace.labelChanges[0].clock).toBe(true)
  })

  it('reads the outcome from an ai-verify line in the chosen comment', () => {
    const verify = observation({ issue: { ...observation().issue, fields: { labels: ['ai-verify-failed'] } },
      comments: { status: 'complete', terminalReached: true, entries: [comment('200', '2026-10-27T01:00:00.000-0400', 'Re-ran it.', 'ai-verify: failed regression-found — still reproduces')] } })
    const trace = rttRecordTrace({ evidence: evidence(verify), eventId: `rtt:${SITE}:477687:comment:200`, evidenceRef: ref })
    expect(trace.decision).toEqual({ rule: 'ai-verify', fixComments: 0, verifyComments: 1 })
    expect(trace.outcome).toEqual({ value: 'failed', from: 'comment', line: 'ai-verify: failed regression-found — still reproduces', code: 'regression-found' })
    expect(trace.comment.matchedLine).toBe('ai-verify: failed regression-found — still reproduces')
  })

  it('marks an edited comment and caps a long comment body', () => {
    const long = observation({ comments: { status: 'complete', terminalReached: true, entries: [
      { ...comment('101', '2026-10-26T20:55:02.051-0400', 'Verified fixed.', 'x'.repeat(5000)), updated: '2026-10-27T09:00:00.000-0400' }] } })
    const trace = rttRecordTrace({ evidence: evidence(long), eventId: `rtt:${SITE}:477687:comment:101`, evidenceRef: ref })
    expect(trace.comment.edited).toBe(true)
    expect(trace.comment.truncated).toBe(true)
    expect(trace.comment.text.length).toBeLessThanOrEqual(2000)
  })

  it('reports a truncated comment read', () => {
    const cut = observation({ comments: { ...observation().comments, status: 'partial', terminalReached: false } })
    expect(rttRecordTrace({ evidence: evidence(cut), eventId: `rtt:${SITE}:477687:comment:101`, evidenceRef: ref }).read.comments)
      .toEqual({ status: 'partial', terminalReached: false, count: 2 })
  })

  it('says the issue is not in the evidence instead of guessing', () => {
    expect(rttRecordTrace({ evidence: evidence(observation()), eventId: `rtt:${SITE}:999:comment:101`, evidenceRef: ref }))
      .toEqual({ schema: 'qa-progress-record-trace/v1', found: false, eventId: `rtt:${SITE}:999:comment:101`, evidence: ref, reason: 'ISSUE_NOT_IN_EVIDENCE' })
    expect(rttRecordTrace({ evidence: evidence(observation()), eventId: 'not-an-event', evidenceRef: ref }).reason).toBe('INVALID_EVENT_ID')
  })
})
