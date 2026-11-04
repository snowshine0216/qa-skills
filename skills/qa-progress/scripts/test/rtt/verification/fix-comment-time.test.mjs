import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { selectIssue } from '../../../lib/rtt/verification/selection.mjs'
import { identityKey } from '../../../lib/rtt/verification/identity.mjs'
import { issueAssociationProved } from '../../../lib/rtt/verification/relevance.mjs'
import { fixCommentFact } from '../../../lib/rtt/verification/fix-comment-fact.mjs'

// D5 (owner, 2026-11-04): a legacy `ai-fix-confirmation` pass with no `ai-verify:` line is timed by the `created`
// instant of its "Verified fixed…" comment. The label-add changelog entry is corroborating trace, and the fallback
// clock only when no fix comment exists.
const FIXED = '2026-10-21T20:49:21.089-0400'
const ADDED = '2026-10-21T20:49:28.775-0400'
const adf = text => ({ type: 'doc', content: text.split('\n').map(line =>
  ({ type: 'paragraph', content: [{ type: 'text', text: line }] })) })
const labelEntry = (id, created, fromString, toString) => ({ id, created, items: [{ field: 'labels', fromString, toString }] })
const fix = (id, created, text = 'Verified fixed on build 11.6.1100.00326.') => ({ id, created, updated: created, body: adf(text) })
const legacy = () => ({
  site: 'strategyagile.atlassian.net', sourceId: 'ai-verify-pass', observedAt: '2026-11-04T01:57:37.313Z',
  issue: { id: '42', key: 'CGWS-9808', fields: { labels: ['ai-discovered', 'ai-fix-confirmation'] } },
  comments: { status: 'complete', terminalReached: true, entries: [
    { id: '1052573', body: 'New pull request created', created: '2026-10-19T09:22:57.893-0400' },
    fix('1056712', FIXED),
  ] },
  history: { status: 'complete', terminalReached: true, entries: [
    labelEntry('3625866', '2026-10-15T23:27:10.453-0400', '', 'ai-discovered'),
    labelEntry('3651211', ADDED, 'ai-discovered', 'ai-discovered ai-fix-confirmation'),
  ] },
})
const project = input => projectVerificationEvidence({ observations: [input] }).events
const codes = event => event.gaps.map(gap => gap.code)
const labelAdd = { historyId: '3651211', at: '2026-10-22T00:49:28.775Z' }

it('D5 times a legacy pass by its fix comment and keeps the label add as corroborating trace', () => {
  const [event, ...rest] = project(legacy())
  expect(rest).toEqual([])
  expect(event).toMatchObject({ outcome: 'pass', code: null, note: '', eventTime: '2026-10-22T00:49:21.089Z',
    eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056712', clock: { original: FIXED, precision: 'instant' },
    trace: { kind: 'fix-comment', commentId: '1056712', labelAdd } })
  expect(event.gaps).toEqual([])
  expect(event.proofRefs[0]).toMatchObject({ commentId: '1056712' })
  expect(event.proofRefs[0]).not.toHaveProperty('historyId')
  expect(issueAssociationProved(event)).toBe(true)
  const window = { start: '2026-10-21T16:00:00.000Z', end: '2026-10-22T16:00:00.000Z' }
  expect(selectIssue([event], identityKey(event.identity), window).selected?.eventId).toBe(event.eventId)
})

// Owner, 2026-11-04 ("Yes, widen matcher"): any text line may carry the fix, optionally after a "Result:" label.
// Live shape (BCIN-10526): a greeting paragraph, then a success panel whose paragraph is a bold "Result:", a "Pass"
// status lozenge (no text node) and "Verified fixed on …".
const lozengeComment = (id, created) => ({ id, created, updated: created, body: { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'mention', attrs: { id: 'x', text: '@Kai Wang' } },
    { type: 'text', text: ' — validation completed on 2026-10-31.' }] },
  { type: 'panel', attrs: { panelType: 'success' }, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Result:', marks: [{ type: 'strong' }] }, { type: 'text', text: ' ' },
    { type: 'status', attrs: { color: 'green', text: 'Pass' } },
    { type: 'text', text: ' Verified fixed on u6btx (web 11.6.1100.00482J / iServer 11.6.1100.00616).' }] }] }] } })
const kindFor = text => { const input = legacy(); input.comments.entries[1] = fix('1056712', FIXED, text); return project(input)[0].trace.kind }

it('D5 dates a comment whose later "Result:" line, after a dropped status lozenge, says Verified fixed', () => {
  const input = legacy()
  input.comments.entries[1] = lozengeComment('1056712', FIXED)
  expect(project(input)[0]).toMatchObject({ eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056712',
    eventTime: '2026-10-22T00:49:21.089Z', trace: { kind: 'fix-comment', commentId: '1056712', labelAdd } })
})

it.each([
  ['a first line', 'Verified fixed on build 1.', 'fix-comment'],
  ['a later line', 'Hi team — validation done.\nVerified fixed on build 1.', 'fix-comment'],
  ['a later "Result:" line', 'Hi team — validation done.\nResult: Verified fixed on build 1.', 'fix-comment'],
  ['leading space and any case', '\n  verified FIXED on build 1.', 'fix-comment'],
  ['"Result:" followed by other text', 'Result: Pass. Verified fixed on build 1.', 'label-history'],
  ['another label prefix', 'Foo: Verified fixed on build 1.', 'label-history'],
  ['a mid-sentence mention', 'The build was verified fixed yesterday.', 'label-history'],
  ['a longer word', 'Verified fixedness is unclear', 'label-history'],
])('D5 matcher decides %s', (_, text, kind) => {
  expect(kindFor(text)).toBe(kind)
})

it('D5 still withholds the time for a tied or edited later-line fix comment', () => {
  const tied = legacy()
  tied.comments.entries = [tied.comments.entries[0], lozengeComment('1056712', FIXED), lozengeComment('1056713', FIXED)]
  expect(project(tied)[0].eventTime).toBeNull()
  expect(codes(project(tied)[0])).toContain('verification-latest-tie')
  const edited = legacy()
  edited.comments.entries[1] = { ...lozengeComment('1056712', FIXED), updated: '2026-10-23T09:00:00.000-0400' }
  expect(project(edited)[0].eventTime).toBeNull()
  expect(codes(project(edited)[0])).toContain('verification-comment-edited')
})

it('D5 picks the newest fix comment in the current label episode, before or after the add (PR #1180 review)', () => {
  const input = legacy()
  input.comments.entries = [...input.comments.entries, fix('1056700', '2026-10-21T08:00:00.000-0400'),
    fix('1056800', '2026-10-21T21:30:00.000-0400')]
  expect(project(input)[0]).toMatchObject({ eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056800',
    eventTime: '2026-10-22T01:30:00.000Z', trace: { kind: 'fix-comment', commentId: '1056800', labelAdd } })
})

it('D5 picks the newest fix comment when label history proves no add', () => {
  const input = legacy()
  input.history.entries = input.history.entries.slice(0, 1)
  input.comments.entries = [...input.comments.entries, fix('1056800', '2026-10-21T21:30:00.000-0400')]
  expect(project(input)[0]).toMatchObject({ eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056800',
    eventTime: '2026-10-22T01:30:00.000Z', trace: { kind: 'fix-comment', commentId: '1056800', labelAdd: null } })
})

it('D5 falls back to the M1 label-add clock when no fix comment exists', () => {
  const input = legacy()
  input.comments.entries = input.comments.entries.slice(0, 1)
  expect(project(input)[0]).toMatchObject({ eventTime: '2026-10-22T00:49:28.775Z',
    eventId: 'rtt:strategyagile.atlassian.net:42:label-history:3651211',
    trace: { kind: 'label-history', historyId: '3651211', supportingComment: null } })
})

it.each([
  ['two fix comments share the chosen instant', input => { input.comments.entries.push(fix('1056713', FIXED)) },
    'verification-latest-tie'],
  ['the chosen fix comment was edited', input => { input.comments.entries[1].updated = '2026-10-23T09:00:00.000-0400' },
    'verification-comment-edited'],
  ['the fix comment is after observation', input => { input.observedAt = '2026-10-22T00:49:00.000Z' }, 'verification-after-observation'],
  ['comments are truncated', input => { input.comments.terminalReached = false }, 'verification-event-time-missing'],
  ['the fix comment id is unproven', input => { input.comments.entries[1].id = 'not an id' },
    'verification-comment-identity-unproven'],
])('D5 withholds the time when %s', (_, mutate, code) => {
  const input = legacy()
  mutate(input)
  const [event] = project(input)
  expect(event.eventTime).toBeNull()
  expect(codes(event)).toContain(code)
})

it('D5 keeps the label-conflict and disagreeing ai-verify gaps', () => {
  const conflict = legacy()
  conflict.issue.fields.labels = ['ai-fix-confirmation', 'ai-verify-failed', 'ai-verify-blocked']
  expect(codes(project(conflict)[0])).toContain('verification-label-conflict')
  expect(project(conflict)[0].eventTime).toBeNull()
  const disagreeing = legacy()
  disagreeing.comments.entries.push({ id: '1056999', body: 'ai-verify: failed fix-not-working', created: '2026-10-22T09:00:00.000-0400' })
  expect(project(disagreeing)[0].eventTime).toBeNull()
})

it('D5 keeps an ai-verify line authoritative over the fix comment', () => {
  const input = legacy()
  input.comments.entries.push({ id: '1056999', body: 'ai-verify: pass not-reproducible', created: '2026-10-22T09:00:00.000-0400' })
  expect(project(input)[0]).toMatchObject({ eventId: 'rtt:strategyagile.atlassian.net:42:comment:1056999', code: 'not-reproducible' })
})

it('fixCommentFact is pure and null when D5 does not apply', () => {
  const input = legacy()
  const frozen = structuredClone(input)
  expect(fixCommentFact(input, input.issue.fields.labels, [])).toMatchObject({ trace: { kind: 'fix-comment' } })
  expect(input).toEqual(frozen)
  expect(fixCommentFact(input, ['ai-fix-confirmation', 'ai-verify-pass'], [])).toBeNull()
  expect(fixCommentFact(input, input.issue.fields.labels, [{ parsed: { ok: true } }])).toBeNull()
})
