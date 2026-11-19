import { describe, it, expect } from 'vitest'
import { activateAnyFailure, activateEntry, activateFromCase, addDays, addEntries, entryFromCase, findDuplicate, nextId, retireEntry } from '../../lib/rules/knownEdit.mjs'
import { emptyRegistry, validateRegistry } from '../../lib/rules/knownRegistry.mjs'
import { kase } from './fixtures.mjs'
import { KEY, entry, registry } from './knownFixtures.mjs'

const proposed = (over = {}, match = { caseKeys: [KEY], signature: null, anyFailure: false }) => entry({ status: 'proposed', ...over }, match)

describe('addDays and ids', () => {
  it('adds calendar days across months and years', () => {
    expect(addDays('2026-11-18', 90)).toBe('2027-02-16')
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01')
  })

  it('allocates the next sequential id', () => {
    expect(nextId(emptyRegistry())).toBe('K-0001')
    expect(nextId(registry([entry({ id: 'K-0009' }), entry({ id: 'K-0003' })]))).toBe('K-0010')
  })

  it('addEntries numbers drafts in order and never mutates the registry', () => {
    const before = registry([entry({ id: 'K-0002' })])
    const frozen = JSON.stringify(before)
    const { registry: next, added } = addEntries(before, [{ ...entry(), id: undefined }, { ...entry({ reason: 'acceptable' }), id: undefined }])
    expect(added.map((e) => e.id)).toEqual(['K-0003', 'K-0004'])
    expect(next.entries.map((e) => e.id)).toEqual(['K-0002', 'K-0003', 'K-0004'])
    expect(JSON.stringify(before)).toBe(frozen)
  })
})

describe('activateEntry', () => {
  it('refuses an entry with no failure matcher and says what to add', () => {
    const out = activateEntry(registry([proposed()]), 'K-0001', '2026-11-18')
    expect(out).toMatchObject({ ok: false, error: 'NO_FAILURE_MATCHER' })
    expect(out.message).toBe('K-0001 has no failure matcher: run known activate K-0001 --from-case <caseId> (binds that case\'s signature) ' +
      'or known activate K-0001 --any-failure, or set match.signature / match.messageMatches in the registry, then activate again.')
  })

  it('activates a proposed entry that has a failure matcher', () => {
    const out = activateEntry(registry([proposed({}, { caseKeys: [KEY], signature: '3fa1c2d9' })]), 'K-0001', '2026-11-18')
    expect(out.ok).toBe(true)
    expect(out.entry).toMatchObject({ id: 'K-0001', status: 'active', activatedAt: '2026-11-18' })
    expect(validateRegistry(out.registry).errors).toEqual([])
  })

  it('an unknown id is an error; an active entry is left unchanged', () => {
    expect(activateEntry(registry([entry()]), 'K-0099', '2026-11-18')).toMatchObject({ ok: false, error: 'UNKNOWN_ID' })
    expect(activateEntry(registry([entry()]), 'K-0001', '2026-11-18')).toMatchObject({ ok: true, unchanged: true })
  })
})

describe('retireEntry', () => {
  it('retires with a date; an unknown id is an error', () => {
    const out = retireEntry(registry([entry()]), 'K-0001', '2026-11-18')
    expect(out.entry).toMatchObject({ status: 'retired', retiredAt: '2026-11-18' })
    expect(retireEntry(registry([entry()]), 'K-0002', '2026-11-18')).toMatchObject({ ok: false, error: 'UNKNOWN_ID' })
  })
})

describe('entryFromCase', () => {
  const c = { ...kase({ tcId: 'BCIN-6585_02', job: 'LibraryWeb_Report_UICheck' }), signature: 'abcd1234', build: { number: 728 } }
  const opts = { today: '2026-11-18', addedBy: 'owner' }

  it('takes caseKey and signature from the case; default reviewBy is +90 days; active', () => {
    const out = entryFromCase(c, { ...opts, reason: 'acceptable' })
    expect(out.ok).toBe(true)
    expect(out.draft).toEqual({
      status: 'active', match: { caseKeys: [c.caseKey], signature: 'abcd1234' }, reason: 'acceptable', jira: null,
      note: 'Accepted difference, not a defect: BCIN-6585_02 on LibraryWeb_Report_UICheck #728, signature abcd1234.',
      addedBy: 'owner', addedAt: '2026-11-18', reviewBy: '2027-02-16', activatedAt: '2026-11-18', source: { caseId: c.caseId },
    })
  })

  it('keeps --note, --review-by and --jira', () => {
    const out = entryFromCase(c, { ...opts, reason: 'jira', jira: 'BCIN-10526', reviewBy: '2027-01-31', note: 'Grid clips' })
    expect(out.draft).toMatchObject({ reason: 'jira', jira: 'BCIN-10526', reviewBy: '2027-01-31', note: 'Grid clips' })
  })

  it.each([
    ['unknown reason', { reason: 'meh' }, /reason: must be one of/],
    ['jira without a key', { reason: 'jira' }, /--jira <KEY> is required with --reason jira/],
    ['a key without reason jira', { reason: 'acceptable', jira: 'BCIN-1' }, /--jira is only for --reason jira/],
    ['reviewBy not after today', { reason: 'acceptable', reviewBy: '2026-11-18' }, /--review-by must be a date after 2026-11-18/],
    ['bad note', { reason: 'acceptable', note: 'see <owner>' }, /note: contains an angle-bracket placeholder/],
  ])('refuses %s', (_, extra, message) => {
    const out = entryFromCase(c, { ...opts, ...extra })
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(message)
  })

  it('refuses a job-level case and a case without a signature', () => {
    const job = { ...kase({ tcId: 'J#job', job: 'J' }), signature: 'abcd1234' }
    expect(entryFromCase(job, { ...opts, reason: 'acceptable' }).errors.join()).toMatch(/job-level case/)
    expect(entryFromCase({ ...c, signature: undefined }, { ...opts, reason: 'acceptable' }).errors.join()).toMatch(/no signature/)
  })
})

describe('findDuplicate', () => {
  it('finds an active entry with the same caseKey and signature', () => {
    const reg = registry([entry({ id: 'K-0003' }), proposed({ id: 'K-0004' })])
    expect(findDuplicate(reg, KEY, '3fa1c2d9')?.id).toBe('K-0003')
    expect(findDuplicate(reg, KEY, 'deadbeef')).toBeNull()
  })
})

describe('activateFromCase', () => {
  const TODAY = '2026-11-18'
  const c = { ...kase({ tcId: 'BCIN-7840_10', job: 'LibraryWeb_Report_UICheck' }), signature: 'abcd1234' }

  it('binds the case signature, activates, and records activatedFrom and activatedAt', () => {
    const out = activateFromCase(registry([proposed()]), 'K-0001', c, TODAY)
    expect(out.ok).toBe(true)
    expect(out.entry).toMatchObject({ status: 'active', activatedAt: TODAY, activatedFrom: c.caseId, match: { caseKeys: [KEY], signature: 'abcd1234', anyFailure: false } })
    expect(validateRegistry(out.registry).errors).toEqual([])
  })

  it('drops a messageMatches so the entry keeps one failure matcher', () => {
    const out = activateFromCase(registry([proposed({}, { caseKeys: [KEY], messageMatches: 'x' })]), 'K-0001', c, TODAY)
    expect(out.entry.match).toEqual({ caseKeys: [KEY], signature: 'abcd1234', anyFailure: false })
    expect(validateRegistry(out.registry).errors).toEqual([])
  })

  it('accepts a job + tcIds entry naming the case', () => {
    const e = proposed({}, { job: 'LibraryWeb_Report_UICheck', tcIds: ['BCIN-7840_10'], signature: null })
    expect(activateFromCase(registry([e]), 'K-0001', c, TODAY)).toMatchObject({ ok: true, entry: { match: { signature: 'abcd1234' } } })
  })

  it.each([
    ['the case is not one of the entry TCs', registry([proposed()]), { ...c, caseKey: 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_11', tcId: 'BCIN-7840_11' },
      'CASE_NOT_IN_ENTRY', /BCIN-7840_11 is not one of K-0001's TCs/],
    ['the case has no signature', registry([proposed()]), { ...c, signature: null }, 'NO_SIGNATURE', /has no signature/],
    ['the entry is active', registry([entry()]), c, 'NOT_PROPOSED', /K-0001 is active; --from-case binds a proposed entry only/],
    ['the entry is retired', registry([entry({ status: 'retired' })]), c, 'NOT_PROPOSED', /K-0001 is retired/],
    ['an unknown id', registry([proposed()]), c, 'UNKNOWN_ID', /no registry entry K-0002/],
  ])('refuses when %s', (_, reg, kaseIn, error, message) => {
    const id = error === 'UNKNOWN_ID' ? 'K-0002' : 'K-0001'
    const out = activateFromCase(reg, id, kaseIn, TODAY)
    expect(out).toMatchObject({ ok: false, error })
    expect(out.message).toMatch(message)
  })
})

describe('activateAnyFailure', () => {
  it('sets match.anyFailure explicitly and activates a proposed entry', () => {
    const out = activateAnyFailure(registry([proposed()]), 'K-0001', '2026-11-18')
    expect(out.entry).toMatchObject({ status: 'active', activatedAt: '2026-11-18', match: { caseKeys: [KEY], signature: null, anyFailure: true } })
    expect(validateRegistry(out.registry).errors).toEqual([])
  })

  it('refuses an entry that is not proposed', () => {
    expect(activateAnyFailure(registry([entry()]), 'K-0001', '2026-11-18')).toMatchObject({ ok: false, error: 'NOT_PROPOSED' })
  })
})
