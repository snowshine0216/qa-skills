import { describe, it, expect } from 'vitest'
import { emptyRegistry, hasFailureMatcher, loadRegistry, validateRegistry } from '../../lib/rules/knownRegistry.mjs'
import { KEY, entry, registry } from './knownFixtures.mjs'

const errorsOf = (reg) => validateRegistry(reg).errors

describe('validateRegistry: valid registries', () => {
  it('accepts the spec example and an empty registry', () => {
    expect(errorsOf(registry([entry()]))).toEqual([])
    expect(errorsOf(emptyRegistry())).toEqual([])
    expect(emptyRegistry()).toEqual({ apiVersion: 'qa-review-registry/v1', entries: [] })
  })

  it.each([
    ['job + tcIds', entry({}, { caseKeys: undefined, job: 'LibraryWeb_Report_UICheck', tcIds: ['BCIN-7840_10'] })],
    ['messageMatches', entry({}, { signature: undefined, messageMatches: 'Notification vs Server Error' })],
    ['anyFailure', entry({}, { signature: undefined, anyFailure: true })],
    ['reason jira with a key', entry({ reason: 'jira', jira: 'BCIN-10526' })],
    ['reason acceptable', entry({ reason: 'acceptable' })],
    ['reason baseline-refresh-suite', entry({ reason: 'baseline-refresh-suite' })],
    ['a proposed entry without a failure matcher', entry({ status: 'proposed' }, { signature: null, anyFailure: false })],
    ['a retired entry', entry({ status: 'retired' })],
    ['provenance and transition dates', entry({ source: { file: 'x-summary.json', row: 'c0' }, activatedAt: '2026-11-17', activatedFrom: 'reporteditor:2026-11-17:wdio-jenkins:J:TC1_01', retiredAt: null })],
  ])('accepts %s', (_, e) => {
    expect(errorsOf(registry([e]))).toEqual([])
  })
})

describe('validateRegistry: invalid registries name the entry', () => {
  it.each([
    ['wrong apiVersion', { apiVersion: 'qa-review-registry/v2', entries: [] }, /apiVersion: must be qa-review-registry\/v1/],
    ['entries not an array', { apiVersion: 'qa-review-registry/v1', entries: {} }, /entries: must be an array/],
    ['not an object', [], /registry: must be an object/],
    ['bad id', registry([entry({ id: 'K-1' })]), /entries\[0\] \(K-1\)\.id: must match K-dddd/],
    ['duplicate id', registry([entry(), entry()]), /entries\[1\] \(K-0001\)\.id: duplicate/],
    ['bad status', registry([entry({ status: 'paused' })]), /status: must be one of active, proposed, retired/],
    ['bad reason', registry([entry({ reason: 'meh' })]), /reason: must be one of jira, wont-fix, acceptable, baseline-refresh-suite/],
    ['jira reason without a key', registry([entry({ reason: 'jira', jira: null })]), /jira: required \(a Jira key\) when reason is jira/],
    ['jira reason with a registry id', registry([entry({ reason: 'jira', jira: 'K-0002' })]), /jira: required \(a Jira key\)/],
    ['a key on a non-jira reason', registry([entry({ jira: 'BCIN-1' })]), /jira: must be null unless reason is jira/],
    ['no TC', registry([entry({}, { caseKeys: undefined })]), /match: needs caseKeys or job \+ tcIds/],
    ['both TC forms', registry([entry({}, { job: 'J', tcIds: ['BCIN-1_01'] })]), /match: caseKeys and job \+ tcIds are exclusive/],
    ['bad caseKey', registry([entry({}, { caseKeys: ['nope'] })]), /match\.caseKeys: "nope" is not adapter:job:tcId/],
    ['job-level caseKey', registry([entry({}, { caseKeys: ['wdio-jenkins:J:J#job'] })]), /match\.caseKeys: "wdio-jenkins:J:J#job" is not adapter:job:tcId/],
    ['bad tcId', registry([entry({}, { caseKeys: undefined, job: 'J', tcIds: ['bcin_1'] })]), /match\.tcIds: "bcin_1" is not a TC id/],
    ['bad signature', registry([entry({}, { signature: 'XYZ' })]), /match\.signature: must be 8 lowercase hex/],
    ['long regex', registry([entry({}, { signature: undefined, messageMatches: 'a'.repeat(201) })]), /match\.messageMatches: regex is 201 characters; at most 200/],
    ['broken regex', registry([entry({}, { signature: undefined, messageMatches: '(' })]), /match\.messageMatches: invalid regex/],
    ['two failure matchers', registry([entry({}, { messageMatches: 'x' })]), /match: signature, messageMatches and anyFailure are exclusive/],
    ['unknown match key', registry([entry({}, { specMatches: 'x' })]), /match\.specMatches: unknown key/],
    ['active without a failure matcher', registry([entry({}, { signature: null })]), /match: an active entry needs signature, messageMatches or anyFailure/],
    ['empty note', registry([entry({ note: ' ' })]), /note: must be a non-empty string/],
    ['placeholder in note', registry([entry({ note: 'see <owner>' })]), /note: contains an angle-bracket placeholder/],
    ['long note', registry([entry({ note: 'x'.repeat(1001) })]), /note: at most 1000 characters/],
    ['control character in note', registry([entry({ note: 'a\u0007b' })]), /note: contains a control character/],
    ['bad dates', registry([entry({ addedAt: '2026-02-30', reviewBy: 'soon' })]), /addedAt: must be YYYY-MM-DD/],
    ['missing addedBy', registry([entry({ addedBy: '' })]), /addedBy: must be a non-empty string/],
    ['unknown entry key', registry([entry({ owner: 'x' })]), /owner: unknown key/],
  ])('%s', (_, reg, message) => {
    const out = validateRegistry(reg)
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(message)
  })
})

describe('hasFailureMatcher', () => {
  it.each([
    [{ signature: '3fa1c2d9' }, true], [{ messageMatches: 'x' }, true], [{ anyFailure: true }, true],
    [{ signature: null, anyFailure: false }, false], [{ caseKeys: [KEY] }, false], [{ messageMatches: '' }, false],
  ])('%j → %s', (match, want) => {
    expect(hasFailureMatcher(match)).toBe(want)
  })
})

describe('loadRegistry', () => {
  it('parses, validates, freezes and compiles messageMatches once', () => {
    const text = JSON.stringify(registry([entry({ id: 'K-0002' }, { signature: undefined, messageMatches: 'Server Error' })]))
    const out = loadRegistry(text)
    expect(out.ok).toBe(true)
    expect(Object.isFrozen(out.registry.entries[0].match)).toBe(true)
    expect(out.compiled['K-0002']).toBeInstanceOf(RegExp)
    expect(out.compiled['K-0002'].test('a Server Error dialog')).toBe(true)
  })

  it('reports bad JSON and invalid content with registry: prefixes', () => {
    expect(loadRegistry('{').errors[0]).toMatch(/^registry: not valid JSON/)
    const bad = loadRegistry(JSON.stringify(registry([entry({ status: 'x' })])))
    expect(bad).toMatchObject({ ok: false, registry: null })
    expect(bad.errors[0]).toMatch(/^registry: entries\[0\]/)
  })
})
