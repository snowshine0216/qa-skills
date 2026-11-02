import { expect, test } from 'vitest'
import { issue, answer, project, freeze, before, at, after, window } from './fixtures/cutoff.mjs'
const identityGap = { key: 'BCIN-1', code: 'ISSUE_IDENTITY_UNPROVEN' }
const invalidIdentities = [
  { issueId: undefined }, { issueId: null }, { issueId: '' }, { issueId: 'not-numeric' },
  { provider: undefined }, { provider: '' },
]
test.each(invalidIdentities)('capture cutoff governs identity failure %j without minting IDs', identity => {
  const row = freeze(issue({ ...identity, observedAt: at, labels: ['ai-escaped'] }))
  expect(project([row])).toMatchObject({ total: 0, escaped: 0, rows: [], gaps: [], status: 'complete' })
  for (const knowledgeCutoff of [at, after]) {
    expect(project([row], { knowledgeCutoff })).toMatchObject({ total: 0, rows: [], gaps: [identityGap], status: 'unknown' })
  }
})
test.each([undefined, null, '', 'not-time', '2026-10-28', '2026-10-28T02:00:00'])('unknown capture %j retains key qualification without another clock', observedAt => {
  const row = freeze(issue({ issueId: null, observedAt, readAt: at, createdAt: window.start }))
  expect(project([row])).toMatchObject({ total: 0, rows: [], gaps: [identityGap], status: 'unknown' })
})
test.each(['2026-10-28T02:00:00Z', '2026-10-28T10:00:00+08:00', '2026-10-28T10:00:00+0800'])('offset-equivalent capture %s has an inclusive cutoff', observedAt => {
  const row = issue({ issueId: null, observedAt })
  expect(project([row]).gaps).toEqual([])
  expect(project([row], { knowledgeCutoff: at }).gaps).toEqual([identityGap])
})
test.each([undefined, null, 'bad', '2027-01-01T00:00:00Z', window.start])('created clock %j never replaces captured eligibility', createdAt => {
  const row = issue({ issueId: null, createdAt, observedAt: at, labels: ['ai-discovered'] })
  expect(project([row]).gaps).toEqual([])
  expect(project([row], { knowledgeCutoff: at }).gaps).toEqual([identityGap])
})
test('future diagnostics preserve complete, partial and existing attributed history without input mutation', () => {
  const earlier = issue({ labels: ['ai-discovered'], status: 'Open' })
  const future = issue({ issueId: null, observedAt: at, labels: ['ai-escaped'] })
  for (const rows of [[], [earlier]]) for (const status of ['complete', 'partial']) {
    const input = freeze({ issues: [...rows, future], coverage: { status } })
    const bytes = JSON.stringify(input)
    expect(project(input.issues, { coverage: input.coverage })).toEqual(project(rows, { coverage: input.coverage }))
    expect(JSON.stringify(input)).toBe(bytes)
  }
  expect(project([earlier, future])).toMatchObject({ total: 1, status: 'complete', rows: [{ status: 'Open' }] })
})
test.each([undefined, 'bad', '2026-10-27T01:00:00Z'])('future identified creation error %j cannot change earlier selection', createdAt => {
  const earlier = issue({ labels: ['ai-discovered'] })
  const future = issue({ observedAt: at, createdAt })
  expect(project([earlier, future])).toEqual(project([earlier]))
  expect(project([earlier, future], { knowledgeCutoff: at }).gaps)
    .toContainEqual(expect.objectContaining({ code: 'ISSUE_SOURCE_TIME_OR_ORDER_UNPROVEN' }))
})
test('equal-clock source disagreement and escaped overlap become visible only at eligible captures', () => {
  const earlier = issue({ labels: ['ai-discovered'] })
  const conflict = issue({ observedAt: at, labels: ['ai-escaped', 'ai-filed'] })
  const disagreement = issue({ observedAt: at, labels: ['ai-assisted'] })
  expect(project([earlier, conflict, disagreement])).toEqual(project([earlier]))
  expect(project([earlier, conflict, disagreement], { knowledgeCutoff: at }).gaps[0].code)
    .toBe('ISSUE_SOURCE_TIME_OR_ORDER_UNPROVEN')
  expect(project([earlier, conflict], { knowledgeCutoff: at })).toMatchObject({
    total: 1, escaped: 1, status: 'partial', conflicts: [{ code: 'M12_M13_LABEL_CONFLICT' }],
  })
})
test('future D reconfirmation and pending miss check preserve earlier answers', () => {
  const row = issue({ missCheck: true })
  const accepted = answer({ recordedAt: row.observedAt })
  const stale = answer({}, { factsDigest: 'changed' })
  const baseline = project([row], { confirmations: [accepted] })
  expect(project([row], { confirmations: [accepted, stale] })).toEqual(baseline)
  expect(project([row], { confirmations: [accepted, stale], knowledgeCutoff: at })).toMatchObject({
    total: 0, gaps: [{ code: 'D_RECONFIRMATION_REQUIRED' }], missCheck: { answered: 0, pending: ['BCIN-1'] },
  })
})
test.each(['ai-label-confirmation', 'ai-close-confirmation'])('future ambiguous %s answers do not change earlier results', type => {
  const row = issue()
  const a = answer({}, { type, aiClose: true })
  const b = answer({}, { type, labels: [], aiClose: false })
  expect(project([row], { confirmations: [a, b] })).toEqual(project([row]))
  expect(project([row], { confirmations: [a, b], knowledgeCutoff: at }).gaps[0].code).toBe('ISSUE_ANSWER_AMBIGUOUS')
})
test('future second-provider facts cannot change applicability of an eligible legacy answer', () => {
  const first = issue(), second = issue({ provider: 'other', observedAt: at })
  const accepted = answer({ recordedAt: first.observedAt })
  expect(project([first, second], { confirmations: [accepted] })).toEqual(project([first], { confirmations: [accepted] }))
  expect(project([first, second], { confirmations: [accepted], knowledgeCutoff: at }).total).toBe(0)
})
test('created cohort endpoints and source-floor disclosure remain independent of future exclusion', () => {
  const rows = [issue({ labels: ['ai-filed'] }), issue({ issueId: '2', createdAt: window.end, labels: ['ai-filed'] })]
  expect(project(rows).total).toBe(1)
  const oldWindow = { start: '2026-09-01T00:00:00Z', end: window.end }
  const future = issue({ issueId: null, observedAt: at })
  expect(project([future], { window: oldWindow })).toMatchObject({ total: 0, gaps: [{ code: 'OUTSIDE_SOURCE_SCOPE' }] })
  expect(project([issue({ labels: ['ai-filed'], createdAt: '2026-09-30T15:59:59Z' })], { window: oldWindow }).total).toBe(0)
})
