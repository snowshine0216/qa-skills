import { expect, test } from 'vitest'
import { projectIssueAttribution } from '../../../lib/attribution/metrics/project.mjs'
const cutoff = '2026-10-28T05:00:00Z'
const window = { start: '2026-10-26T16:00:00Z', end: '2026-10-27T16:00:00Z' }
const answer = (aiClose = true, extra = {}) => ({ provider: 'site', recordedAt: '2026-10-27T03:00:00Z', revisionId: 'r1',
  snapshot: { type: 'ai-close-confirmation', issueKey: 'BCIN-999', aiClose, sourceRef: 'owner-reply' }, ...extra })
const issue = (extra = {}) => ({ provider: 'site', issueId: '9', key: 'BCIN-999', createdAt: window.start,
  observedAt: '2026-10-27T02:00:00Z', labels: [], factsDigest: 'facts', ...extra })
const project = (confirmations, issues = [], knowledgeCutoff = cutoff) => projectIssueAttribution({ issues, confirmations,
  window, knowledgeCutoff, coverage: { status: 'complete' } })
test('accepted unjoined R retains positive provenance without inventing an issue or D question', () => {
  const input = [answer()], before = JSON.stringify(input), result = project(input)
  expect(result).toMatchObject({ total: 0, rows: [], missCheck: { eligible: 0, answered: 0 } })
  expect(result.status).not.toBe('complete')
  expect(result.gaps).toContainEqual(expect.objectContaining({ key: 'BCIN-999', code: 'ATTRIBUTION_UNJOINED_ANSWER' }))
  expect(JSON.stringify(result.unjoinedAnswers)).toContain('owner-reply')
  expect(JSON.stringify(input)).toBe(before)
})
test('effective negatives retain history but do not force a positive population gap', () => {
  for (const confirmations of [[answer(false)], [answer(), answer(false, { recordedAt: cutoff, revisionId: 'r2' })],
    [answer(true, { snapshot: { type: 'ai-label-confirmation', issueKey: 'BCIN-999', labels: [] } })]]) {
    const result = project(confirmations)
    expect(result).toMatchObject({ total: 0, status: 'complete', gaps: [] })
    expect(result.unjoinedAnswers).toHaveLength(1)
    expect(result.unjoinedAnswers[0].contribution).toBe('noncontributing')
  }
})
test('conflicting possible positives qualify; known-future answers do not leak', () => {
  expect(project([answer(), answer(false)]).status).not.toBe('complete')
  expect(project([answer()], [], '2026-10-27T02:59:59Z')).toMatchObject({ status: 'complete', gaps: [] })
  expect(project([answer()], [], '2026-10-27T03:00:00Z').status).not.toBe('complete')
})
test('eligible provider/identity/cohort history proves rekeys and out-of-window/source-floor joins', () => {
  for (const createdAt of [window.start, '2026-09-01T00:00:00Z', window.end]) {
    const history = [issue({ createdAt }), issue({ createdAt, key: 'MOVE-9', observedAt: cutoff })]
    expect(project([answer()], history).unjoinedAnswers).toEqual([])
  }
  expect(project([answer()], [issue({ observedAt: '2026-10-29T00:00:00Z' })]).status).not.toBe('complete')
})
test('foreign providers, ambiguous aliases and inconsistent creation never prove an answer join', () => {
  for (const issues of [[issue({ provider: 'foreign' })], [issue(), issue({ issueId: '10' })],
    [issue({ createdAt: null })], [issue(), issue({ createdAt: window.end, observedAt: cutoff })]]) {
    const result = project([answer()], issues)
    expect(result.unjoinedAnswers).toHaveLength(1)
    expect(result.fixConfirmation).toBe(0)
  }
})
test('unresolved D positives retain digest/pending-write history without valid discovery or miss-check eligibility', () => {
  const d = answer(true, { snapshot: { type: 'ai-label-confirmation', issueKey: 'BCIN-999', labels: ['discovered'],
    factsDigest: 'unbound', labelWrite: { labels: ['ai-discovered'] }, sourceRef: 'pending-owner-D' } })
  const result = project([d])
  expect(result).toMatchObject({ discovered: 0, total: 0, missCheck: { eligible: 0, answered: 0, pending: [] } })
  expect(result.unjoinedAnswers[0]).toMatchObject({ contribution: 'unproven-positive', answers: [d] })
})
test('unknown answer clocks remain conservative and frozen eligible history is never mutated', () => {
  const input = Object.freeze([Object.freeze(answer(true, { recordedAt: null }))])
  expect(project(input).unjoinedAnswers[0].contribution).toBe('unproven-positive')
  expect(project([answer(), answer(false, { recordedAt: cutoff, revisionId: 'no' })]).unjoinedAnswers[0].answers).toHaveLength(2)
})
test.each([null, 'discovered', {}])('malformed D label shape %j is not explicit none and cannot crash projection', labels => {
  const d = answer(true, { snapshot: { type: 'ai-label-confirmation', issueKey: 'BCIN-999', labels } })
  const result = project([d])
  expect(result).toMatchObject({ total: 0, rows: [], missCheck: { eligible: 0, answered: 0 } })
  expect(result.status).not.toBe('complete')
  expect(result.unjoinedAnswers[0].contribution).toBe('unproven-positive')
})
test.each([null, 'yes', 0])('malformed R value %j cannot masquerade as an explicit negative', aiClose => {
  const result = project([answer(aiClose)])
  expect(result.status).not.toBe('complete')
  expect(result).toMatchObject({ total: 0, fixConfirmation: 0, missCheck: { eligible: 0 } })
  expect(result.unjoinedAnswers[0].contribution).toBe('unproven-positive')
})
