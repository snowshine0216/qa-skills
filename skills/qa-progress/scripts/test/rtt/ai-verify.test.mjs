import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { AI_VERIFY_SOURCE_IDS, definitionsFor } from '../../lib/sources/definitions.mjs'
import { outcomeOfLabels, parseVerifyComment, readVerifyOutcomes, countOutcomes, normalizeVerifyCode } from '../../lib/rtt/ai-verify.mjs'

// A2-03 (#1117): RTT verification sources — ai-verify-* labels plus the Jira Bot reason comment.
describe('parseVerifyComment', () => {
  test.each([
    ['ai-verify: failed fix-not-working — still crashes on save', { outcome: 'failed', code: 'fix-not-working', note: 'still crashes on save' }],
    ['ai-verify: failed regression-found — grid sort broke', { outcome: 'failed', code: 'regression-found', note: 'grid sort broke' }],
    ['ai-verify: blocked build-not-deployed — 11.6.0700 not on env', { outcome: 'blocked', code: 'build-not-deployed', note: '11.6.0700 not on env' }],
    ['ai-verify: blocked env-down — 502 on login', { outcome: 'blocked', code: 'env-down', note: '502 on login' }],
    ['ai-verify: blocked access-denied — no ACL', { outcome: 'blocked', code: 'access-denied', note: 'no ACL' }],
    ['ai-verify: blocked data-missing — cube unpublished', { outcome: 'blocked', code: 'data-missing', note: 'cube unpublished' }],
    ['ai-verify: blocked steps-unclear — no repro steps', { outcome: 'blocked', code: 'steps-unclear', note: 'no repro steps' }],
    ['ai-verify: pass not-reproducible — cannot reproduce on 0700', { outcome: 'pass', code: 'not-reproducible', note: 'cannot reproduce on 0700' }],
    ['ai-verify: pass — verified on build 0700', { outcome: 'pass', code: null, note: 'verified on build 0700' }],
    ['ai-verify: pass', { outcome: 'pass', code: null, note: '' }],
    ['ai-verify: failed — the dialog still hangs', { outcome: 'failed', code: 'unknown', note: 'the dialog still hangs' }],
    ['ai-verify: blocked', { outcome: 'blocked', code: 'unknown', note: '' }],
    ['ai-verify: blocked env-gone — host deleted', { outcome: 'blocked', code: 'unknown', note: 'env-gone — host deleted' }],
    ['ai-verify: failed env-down — wrong family', { outcome: 'failed', code: 'unknown', note: 'env-down — wrong family' }],
    ['AI-Verify:  Blocked  ENV-DOWN -- 502', { outcome: 'blocked', code: 'env-down', note: '502' }],
    ['Bot run 42\nai-verify: failed fix-not-working — x\nthanks', { outcome: 'failed', code: 'fix-not-working', note: 'x' }],
  ])('%j parses', (text, expected) => expect(parseVerifyComment(text)).toEqual({ ok: true, ...expected }))

  test.each([
    ['looks good to me'], ['ai-verify: maybe — not sure'], ['ai-verify:'], [''], [null], [42],
    ['ai-verify: constructor unexpected note'], ['ai-verify: __proto__ unexpected note'],
    ['ai-verify: prototype unexpected note'], ['ai-verify: unknown unexpected note'],
  ])('%j is malformed', text => expect(parseVerifyComment(text)).toEqual({ ok: false, reason: 'malformed' }))
})

describe('outcomeOfLabels', () => {
  test.each([
    [['ai-verify-pass'], 'pass'], [['ai-fix-confirmation'], 'pass'], [['ai-fix-confirmation', 'ai-verify-pass'], 'pass'],
    [['ai-verify-failed'], 'failed'], [['ai-verify-blocked'], 'blocked'], [['ai-filed'], null], [[], null],
    [['ai-fix-confirmation', 'ai-verify-failed'], 'failed'],
  ])('%j -> %s', (labels, expected) => expect(outcomeOfLabels(labels)).toBe(expected))
})

test('the three sources are defined; pass also reads ai-fix-confirmation during migration', () => {
  const defs = definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))
  expect(defs.map(d => d.sourceId)).toEqual(['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked'])
  expect(defs[0].query).toContain('labels in (ai-verify-pass, ai-fix-confirmation)')
  expect(defs[1].query).toContain('labels = ai-verify-failed')
  expect(defs[2].query).toContain('labels = ai-verify-blocked')
  expect(defs.every(d => d.kind === 'ai-verify' && d.signal === 'label')).toBe(true)
})

test('RTT verification queries include older defects while AI-label discovery keeps its creation cutoff', () => {
  const defs = definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))
  expect(defs.map(definition => definition.query)).toEqual([
    'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC',
    'labels = ai-verify-failed ORDER BY created ASC',
    'labels = ai-verify-blocked ORDER BY created ASC',
  ])
  const discovery = definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }])
  expect(discovery.every(definition => definition.query.includes('created >= "2026-09-30 12:00"'))).toBe(true)
})

// Jira is stubbed at the reader boundary: one search per source, one comment read per issue.
const stubJira = (bySource, comments) => ({
  search: async definition => bySource[definition.sourceId] ?? [],
  comments: async issueKey => comments[issueKey] ?? [],
})

test('reads outcomes; an issue with old and new labels counts once; not-reproducible counts as passed', async () => {
  const both = { key: 'BCIN-1', labels: ['ai-fix-confirmation', 'ai-verify-pass'] }
  const jira = stubJira({
    'ai-verify-pass': [both, { key: 'BCIN-2', labels: ['ai-verify-pass'] }, { key: 'BCIN-5', labels: ['ai-fix-confirmation'] }, both],
    'ai-verify-failed': [{ key: 'BCIN-3', labels: ['ai-verify-failed'] }],
    'ai-verify-blocked': [{ key: 'BCIN-4', labels: ['ai-verify-blocked'] }],
  }, {
    'BCIN-2': ['ai-verify: pass not-reproducible — gone on 0700'],
    'BCIN-3': ['ai-verify: failed fix-not-working — old', 'ai-verify: failed regression-found — newest wins'],
    'BCIN-4': ['ai-verify: blocked — no code given'],
  })
  const result = await readVerifyOutcomes(jira)
  expect(result.items).toEqual([
    { issueKey: 'BCIN-1', outcome: 'pass', code: null, note: '', reasonComment: 'missing' },
    { issueKey: 'BCIN-2', outcome: 'pass', code: 'not-reproducible', note: 'gone on 0700', reasonComment: 'ok' },
    { issueKey: 'BCIN-3', outcome: 'failed', code: 'regression-found', note: 'newest wins', reasonComment: 'ok' },
    { issueKey: 'BCIN-4', outcome: 'blocked', code: 'unknown', note: 'no code given', reasonComment: 'ok' },
    { issueKey: 'BCIN-5', outcome: 'pass', code: null, note: '', reasonComment: 'missing' },
  ])
  expect(result.counts).toEqual({ pass: 3, failed: 1, blocked: 1, notReproducible: 1 })
})

test('a comment whose outcome disagrees with the label is ignored; the label decides', async () => {
  const jira = stubJira({ 'ai-verify-blocked': [{ key: 'BCIN-9', labels: ['ai-verify-blocked'] }] },
    { 'BCIN-9': ['ai-verify: pass — wrong', 'garbage'] })
  expect((await readVerifyOutcomes(jira)).items).toEqual([
    { issueKey: 'BCIN-9', outcome: 'blocked', code: 'unknown', note: '', reasonComment: 'missing' }])
})

test('the module has no Jira write path', () => {
  const source = readFileSync(new URL('../../lib/rtt/ai-verify.mjs', import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(PUT|POST|fetch|addLabel|apply)\b/)
})

test('SKILL.md documents the reason comment format', () => {
  const skill = readFileSync(new URL('../../../SKILL.md', import.meta.url), 'utf8')
  expect(skill).toContain('ai-verify: <outcome> [<code>] — <note>')
  for (const code of ['fix-not-working', 'regression-found', 'build-not-deployed', 'env-down', 'access-denied',
    'data-missing', 'steps-unclear', 'not-reproducible']) expect(skill).toContain(`\`${code}\``)
})


test.each([
  ['blocked', 'not-reproducible', 'unknown'], ['failed', 'env-down', 'unknown'],
  ['pass', 'env-down', 'unknown'], ['failed', 'alien-code', 'unknown'],
  ['pass', 'unknown', 'unknown'], ['pass', null, null], ['pass', '', null],
  ['blocked', null, 'unknown'], ['failed', undefined, 'unknown'],
  ['blocked', 'ENV-DOWN', 'env-down'], ['pass', 'not-reproducible', 'not-reproducible'],
])('canonical reason for %s/%s is %s', (outcome, code, expected) => {
  expect(normalizeVerifyCode(outcome, code)).toBe(expected)
})

test('not-reproducible is strictly a pass subset', () => {
  expect(countOutcomes([{ outcome: 'blocked', code: 'not-reproducible' },
    { outcome: 'failed', code: 'not-reproducible' }, { outcome: 'pass', code: 'not-reproducible' }]))
    .toEqual({ pass: 1, failed: 1, blocked: 1, notReproducible: 1 })
})
