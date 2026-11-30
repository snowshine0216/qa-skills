// V3.2: an auto-mode not-testable verdict needs results.json not_testable { category, reason }.
import { describe, it, expect } from 'vitest'
import { missingNotTestableField, NOT_TESTABLE_CATEGORIES, notTestableRefusal } from '../../lib/verify/notTestableGuard.mjs'

const RUN_DIR = '/main/output/defect-verify/BCIN-1/20261130T0900Z-claude'
const GOOD = { category: 'unsupported-surface', reason: 'native iOS app' }

describe('NOT_TESTABLE_CATEGORIES', () => {
  it('is the five SPEC categories', () => {
    expect(NOT_TESTABLE_CATEGORIES).toEqual(['unsupported-surface', 'needs-hardware', 'needs-human-judgement', 'third-party', 'other'])
  })
})

describe('missingNotTestableField', () => {
  it('is null for every category with a reason', () => {
    for (const category of NOT_TESTABLE_CATEGORIES) expect(missingNotTestableField({ not_testable: { category, reason: 'r' } })).toBeNull()
  })
  it('names not_testable when the object is missing', () => {
    for (const r of [{}, { not_testable: null }, { not_testable: [] }, { not_testable: 'x' }, null]) expect(missingNotTestableField(r)).toBe('not_testable')
  })
  it('names not_testable.category when it is not one of the categories', () => {
    for (const category of [undefined, '', 'mobile', 3]) expect(missingNotTestableField({ not_testable: { ...GOOD, category } })).toBe('not_testable.category')
  })
  it('names not_testable.reason when it is empty', () => {
    for (const reason of [undefined, '', '  ', 1]) expect(missingNotTestableField({ not_testable: { ...GOOD, reason } })).toBe('not_testable.reason')
  })
})

const reader = (results) => ({
  readJson: (p) => {
    if (!p.endsWith('/results.json')) throw new Error(`unexpected ${p}`)
    if (results instanceof Error) throw results
    return results
  },
})

describe('notTestableRefusal', () => {
  it('step open: another verdict or an unreadable results.json passes', () => {
    expect(notTestableRefusal(RUN_DIR, reader({ verdict: 'blocked' }))).toBeNull()
    expect(notTestableRefusal(RUN_DIR, reader(new Error('ENOENT')))).toBeNull()
  })
  it('step open: not-testable without evidence refuses with exit 2 naming the field and the categories', () => {
    const res = notTestableRefusal(RUN_DIR, reader({ verdict: 'not-testable', not_testable: { category: 'other' } }))
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/^defect-verify: refused: .*not_testable\.reason/)
    expect(res.stderr).toContain('unsupported-surface, needs-hardware, needs-human-judgement, third-party, other')
    expect(res.stderr.trim().split('\n')).toHaveLength(1)
  })
  it('step open: not-testable with evidence passes', () => {
    expect(notTestableRefusal(RUN_DIR, reader({ verdict: 'not-testable', not_testable: GOOD }))).toBeNull()
  })
  it('claimed: checks the evidence whatever results.json verdict says; an unreadable file refuses', () => {
    expect(notTestableRefusal(RUN_DIR, reader({ verdict: 'pass' }), { claimed: true }).code).toBe(2)
    expect(notTestableRefusal(RUN_DIR, reader({ not_testable: GOOD }), { claimed: true })).toBeNull()
    expect(notTestableRefusal(RUN_DIR, reader(new Error('ENOENT')), { claimed: true }).stderr).toMatch(/readable results\.json: ENOENT/)
  })
})
