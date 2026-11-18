import { describe, it, expect } from 'vitest'
import { expiredEntries, knownDecision, knownRecord, knownRule, matchKnown } from '../../lib/rules/known.mjs'
import { loadRegistry } from '../../lib/rules/knownRegistry.mjs'
import { kase } from './fixtures.mjs'
import { KEY, entry, registry } from './knownFixtures.mjs'

const AS_OF = '2026-11-18'
const load = (entries) => {
  const out = loadRegistry(JSON.stringify(registry(entries)))
  if (!out.ok) throw new Error(out.errors.join('; '))
  return out
}
const uiCase = (over = {}) => ({
  ...kase({ tcId: 'BCIN-7840_10', job: 'LibraryWeb_Report_UICheck', excerpt: '[0-0] Error: Notification vs Server Error differs' }),
  signature: '3fa1c2d9', ...over,
})
const idOf = (loaded, c = uiCase()) => matchKnown(loaded, c, AS_OF)?.id ?? null

describe('matchKnown: the TC and the failure must both match', () => {
  it.each([
    ['caseKey + signature', [entry()], uiCase(), 'K-0001'],
    ['job + tcIds + signature', [entry({}, { caseKeys: undefined, job: 'LibraryWeb_Report_UICheck', tcIds: ['BCIN-7840_10'] })], uiCase(), 'K-0001'],
    ['another signature', [entry()], uiCase({ signature: 'deadbeef' }), null],
    ['another TC', [entry()], { ...uiCase(), caseKey: 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_11', tcId: 'BCIN-7840_11' }, null],
    ['same tcId, another job', [entry({}, { caseKeys: undefined, job: 'Other', tcIds: ['BCIN-7840_10'] })], uiCase(), null],
    ['messageMatches on the excerpt', [entry({}, { signature: undefined, messageMatches: 'Notification vs Server' })], uiCase({ signature: 'deadbeef' }), 'K-0001'],
    ['messageMatches miss', [entry({}, { signature: undefined, messageMatches: 'timeout' })], uiCase(), null],
    ['anyFailure', [entry({}, { signature: undefined, anyFailure: true })], uiCase({ signature: 'deadbeef' }), 'K-0001'],
    ['proposed', [entry({ status: 'proposed' })], uiCase(), null],
    ['retired', [entry({ status: 'retired' })], uiCase(), null],
    ['expired (reviewBy before the review date)', [entry({ reviewBy: '2026-11-17' })], uiCase(), null],
    ['due today (reviewBy = review date)', [entry({ reviewBy: AS_OF })], uiCase(), 'K-0001'],
  ])('%s', (_, entries, c, want) => {
    expect(idOf(load(entries), c)).toBe(want)
  })

  it('a TC-only proposed entry (seeded, no failure matcher) never matches', () => {
    expect(idOf(load([entry({ status: 'proposed' }, { signature: null, anyFailure: false })]))).toBeNull()
  })

  it('runs messageMatches on the bounded excerpt only (first 4096 characters)', () => {
    const loaded = load([entry({}, { signature: undefined, messageMatches: 'NEEDLE' })])
    expect(idOf(loaded, uiCase({ excerpt: `${'x'.repeat(4096)}NEEDLE` }))).toBeNull()
    expect(idOf(loaded, uiCase({ excerpt: `${'x'.repeat(4000)}NEEDLE` }))).toBe('K-0001')
  })

  it('the lowest id wins when several entries match', () => {
    expect(idOf(load([entry({ id: 'K-0007' }), entry({ id: 'K-0003', reason: 'acceptable' })]))).toBe('K-0003')
  })
})

describe('knownDecision', () => {
  it('reason jira → knownRef is the Jira key; the note is the entry note, verbatim', () => {
    const e = entry({ reason: 'jira', jira: 'BCIN-10526', note: 'Grid {job} overlaps & clips' })
    expect(knownDecision(e)).toEqual({ class: 'KNOWN', knownRef: 'BCIN-10526', ruleId: 'R-KNOWN', note: 'Grid {job} overlaps & clips (registry K-0001, jira).' })
  })

  it('a note ending in a period does not get a second one before the registry ref', () => {
    expect(knownDecision(entry({ note: 'Accepted shift.' })).note).toBe('Accepted shift (registry K-0001, wont-fix).')
  })

  it('any other reason → knownRef is the K id', () => {
    expect(knownDecision(entry())).toMatchObject({ knownRef: 'K-0001', note: expect.stringMatching(/\(registry K-0001, wont-fix\)\.$/) })
  })

  it('an anyFailure entry says so on the card', () => {
    expect(knownDecision(entry({}, { signature: undefined, anyFailure: true })).note)
      .toMatch(/\(registry K-0001, wont-fix; matches any failure of this TC\)\.$/)
  })
})

describe('knownRule (the decide built-in)', () => {
  it('returns the decision for a matching case and null otherwise', () => {
    const rule = knownRule({ loaded: load([entry()]), asOf: AS_OF })
    expect(rule(uiCase())).toMatchObject({ class: 'KNOWN', knownRef: 'K-0001', ruleId: 'R-KNOWN' })
    expect(rule(uiCase({ signature: 'deadbeef' }))).toBeNull()
  })

  it('an empty or missing registry matches nothing', () => {
    expect(knownRule({ loaded: load([]), asOf: AS_OF })(uiCase())).toBeNull()
    expect(knownRule({ loaded: null, asOf: AS_OF })(uiCase())).toBeNull()
  })
})

describe('expiredEntries and knownRecord', () => {
  const entries = [
    entry({ id: 'K-0001' }),
    entry({ id: 'K-0002', reviewBy: '2026-11-01', note: 'old accepted shift' }),
    entry({ id: 'K-0003', status: 'proposed', reviewBy: '2026-11-01' }),
    entry({ id: 'K-0004', status: 'retired', reviewBy: '2026-11-01' }),
  ]

  it('lists active entries past their reviewBy only', () => {
    expect(expiredEntries(load(entries).registry, AS_OF)).toEqual([{ id: 'K-0002', note: 'old accepted shift', reviewBy: '2026-11-01' }])
  })

  it('records totals, matched entries with their case ids, and expired entries', () => {
    const c = uiCase()
    const decided = { ...c, decision: { class: 'KNOWN', decidedBy: 'rule:R-KNOWN' } }
    const other = { ...uiCase({ signature: 'deadbeef' }), caseId: 'x', decision: { class: 'ENV', decidedBy: 'rule:R-ENV-NETWORK' } }
    expect(knownRecord(load(entries), [decided, other], AS_OF)).toEqual({
      entries: 4, active: 2, proposed: 1, retired: 1,
      matched: [{ id: 'K-0001', caseIds: [c.caseId] }],
      expired: [{ id: 'K-0002', note: 'old accepted shift', reviewBy: '2026-11-01' }],
    })
  })

  it('works without a registry', () => {
    expect(knownRecord(null, [], AS_OF)).toEqual({ entries: 0, active: 0, proposed: 0, retired: 0, matched: [], expired: [] })
  })
})

describe('caseKey shape used by the fixtures', () => {
  it('matches the case built by the shared fixture', () => {
    expect(uiCase().caseKey).toBe(KEY)
  })
})
