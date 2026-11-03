import { expect, test } from 'vitest'
import { projectIssueAttribution } from '../../../lib/attribution/metrics/project.mjs'
const start = '2026-10-26T16:00:00Z', end = '2026-10-27T16:00:00Z', knowledgeCutoff = '2026-10-30T00:00:00Z'
const issue = (issueId, labels = [], extra = {}) => ({ provider: 'site', issueId, key: `BCIN-${issueId}`, createdAt: '2026-10-27T00:00:00.000+08:00', observedAt: '2026-10-27T02:00:00Z', labels, factsDigest: 'facts', missCheck: true, ...extra })
const answer = (key, labels, recordedAt = '2026-10-28T00:00:00Z', extra = {}) => ({ recordedAt, revisionId: `answer-${key}-${recordedAt}`, snapshot: { type: 'ai-label-confirmation', issueKey: key, factsDigest: 'facts', labels, reviewer: 'owner', sourceRef: 'owner-reply', labelWrite: { labels: labels.map(label => `ai-${label}`) }, ...extra } })
const project = (issues, confirmations = [], extra = {}) => projectIssueAttribution({ issues, confirmations, window: { start, end }, knowledgeCutoff, ...extra })
test('immutable identity union, alias/rekey, provider separation and escaped conflict retain independent units', () => {
  const result = project([issue('1', ['ai-discovered','ai-filed','ai-assisted','ai-escaped']), issue('1', ['ai-discovered','ai-filed','ai-assisted','ai-escaped'], { key: 'MOVE-1' }), issue('2', ['ai-escaped']), issue('1', ['ai-discovered'], { provider: 'other' })])
  expect(result).toMatchObject({ total: 2, discovered: 2, filed: 1, assisted: 1, escaped: 2, unit: 'distinct issue' })
  expect(result.rows.find(row => row.provider === 'site' && row.issueId === '1').aliases).toContain('MOVE-1')
  expect(result.conflicts).toHaveLength(1)
})
test('four discovered-only pending answers count in original created window without filed', () => {
  const issues = [1,2,3,4].map(n => issue(String(n)))
  const answers = issues.map(row => answer(row.key, ['discovered']))
  expect(project(issues, answers)).toMatchObject({ discovered: 4, filed: 0, total: 4, missCheck: { eligible: 4, answered: 4, pending: [] } })
  expect(project(issues, answers, { knowledgeCutoff: '2026-10-27T23:59:59Z' })).toMatchObject({ total: 0, missCheck: { answered: 0 } })
  expect(project(issues, answers, { knowledgeCutoff: '2026-10-28T00:00:00Z' }).total).toBe(4)
})
test('changed unlabelled digest needs reconfirmation while landed requested label retains accepted contribution', () => {
  const confirmation = answer('BCIN-1', ['discovered'])
  expect(project([issue('1', [], { factsDigest: 'changed' })], [confirmation]).total).toBe(0)
  expect(project([issue('1', ['ai-discovered'], { factsDigest: 'changed' })], [confirmation]).missCheck.answered).toBe(1)
  expect(project([issue('1')], [answer('BCIN-1', ['escaped'])])).toMatchObject({ escaped: 0, total: 0 })
})
test('source and answer revisions obey one cutoff; created precision, source floor and missing identity stay qualified', () => {
  const rows = [issue('1', ['ai-discovered']), issue('1', [], { observedAt: '2026-10-29T00:00:00Z' }), issue('2', ['ai-filed'], { createdAt: end }), issue('3', ['ai-assisted'], { createdAt: '2026-09-30T15:59:59Z' }), issue(null, ['ai-discovered'])]
  expect(project(rows).total).toBe(0)
  expect(project(rows, [], { knowledgeCutoff: '2026-10-28T00:00:00Z' }).total).toBe(1)
  expect(project(rows).gaps.some(gap => gap.code === 'ISSUE_IDENTITY_UNPROVEN')).toBe(true)
})
test('R yes/no/reversal and reopened independently labelled issue keep accepted meanings', () => {
  const r = (aiClose, recordedAt) => ({ recordedAt, revisionId: recordedAt, snapshot: { type: 'ai-close-confirmation', issueKey: 'BCIN-1', aiClose } })
  const history = [r(true,'2026-10-27T03:00:00Z'),r(false,'2026-10-28T03:00:00Z'),r(true,'2026-10-29T03:00:00Z')]
  expect(project([issue('1')], history, { knowledgeCutoff: '2026-10-28T04:00:00Z' }).total).toBe(0)
  expect(project([issue('1')], history).total).toBe(1)
  expect(project([issue('1',['ai-fix-confirmation'],{ status:'Reopened' })], history, { knowledgeCutoff: '2026-10-28T04:00:00Z' }).total).toBe(1)
})
test('a provider-bound owner answer cannot label a same-key issue at another site and conflicts stay qualified',()=>{
 const rows=[issue('1',[],{provider:'site'}),issue('1',[],{provider:'other'})]
 expect(project(rows,[{...answer('BCIN-1',['discovered']),provider:'site'}]).total).toBe(1)
 const conflict=project([issue('1',['ai-discovered','ai-escaped'])],[],{coverage:{status:'complete'}})
 expect(conflict.status).toBe('partial')
})
test('changed already AI-labelled facts keep accepted D contributions; only still-unlabelled changes require reconfirmation',()=>{
 const confirmation=answer('BCIN-1',['discovered'])
 expect(project([issue('1',['ai-assisted'],{factsDigest:'new-labelled'})],[confirmation])).toMatchObject({discovered:1,assisted:1,total:1,missCheck:{answered:1}})
 expect(project([issue('1',[],{factsDigest:'new-unlabelled'})],[confirmation])).toMatchObject({discovered:0,total:0,missCheck:{answered:0}})
})
test('future captured key-only identity gaps start at the observation cutoff', () => {
  const future = issue(null, ['ai-discovered'], { observedAt: '2026-10-28T02:00:00Z' })
  const options = { coverage: { status: 'complete' }, knowledgeCutoff: '2026-10-27T03:00:00Z' }
  expect(project([future], [], options)).toMatchObject({ total: 0, status: 'complete', gaps: [] })
  expect(project([future], [], { ...options, knowledgeCutoff: future.observedAt }).gaps)
    .toEqual([{ key: 'BCIN-null', code: 'ISSUE_IDENTITY_UNPROVEN' }])
})
test('rows expose write state: a discovered-only answer with a pending Jira write differs from one whose label landed', () => {
  const withWrite = (key, labelWrite) => answer(key, ['discovered'], undefined, { labelWrite })
  const issues = [issue('1'), issue('2', ['ai-discovered']), issue('3'), issue('4', ['ai-discovered'])]
  const result = project(issues, [withWrite('BCIN-1', { labels: ['ai-discovered'] }), withWrite('BCIN-2', { labels: ['ai-discovered'] }), withWrite('BCIN-3', null), withWrite('BCIN-4', null)])
  expect(result.rows.map(row => [row.key, row.writeState])).toEqual([['BCIN-1', 'pending'], ['BCIN-2', 'applied'], ['BCIN-3', 'none'], ['BCIN-4', 'none']])
  expect(project([issue('5', ['ai-filed'])]).rows[0].writeState).toBe('none')
})
