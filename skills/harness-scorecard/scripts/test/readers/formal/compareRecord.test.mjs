// formal/compare.json (formal-compare/v1, SPEC formal-integration "Contracts"): the arrows an older plan without a
// model exercises. Pure. A record that breaks the contract returns problems, never facts.
import { describe, expect, it } from 'vitest'
import { compareFacts } from '../../../lib/readers/formal/compareRecord.mjs'

const arrow = (n, frozen, extra = {}) => ({ n, from: 'Editor live, matches saved', step: `step ${n}`, to: 'Editor live, matches saved, grid changed (unsaved)', cases: `TC-0${n} s1`, frozen, ...extra })
const record = (patch = {}) => ({
  schema: 'formal-compare/v1', at: '2026-11-25T06:10:00Z', folder: 'BCIN-6386-formal', against: 'BCIN-6386',
  method: 'judgement against the old case step text', source: 'docs/plans/x/r6-comparison.md',
  arrows: [arrow(1, false), arrow(5, true)], ...patch,
})

describe('compareFacts', () => {
  it('the old plan, when the comparison was made, and each arrow it exercises with its cases and whether at freeze', () => {
    expect(compareFacts(record(), 'BCIN-6386-formal')).toEqual({
      facts: {
        kind: 'compare', folder: 'BCIN-6386-formal', against: 'BCIN-6386', at: '2026-11-25T06:10:00Z',
        method: 'judgement against the old case step text', source: 'docs/plans/x/r6-comparison.md',
        arrows: [
          { n: 1, from: 'Editor live, matches saved', step: 'step 1', to: 'Editor live, matches saved, grid changed (unsaved)', cases: 'TC-01 s1', frozen: false },
          { n: 5, from: 'Editor live, matches saved', step: 'step 5', to: 'Editor live, matches saved, grid changed (unsaved)', cases: 'TC-05 s1', frozen: true },
        ],
      },
    })
  })

  it('optional fields read null, never guessed', () => {
    const { facts } = compareFacts(record({ at: undefined, method: undefined, source: undefined, arrows: [{ ...arrow(2, true), n: undefined, cases: undefined }] }), 'F-1')
    expect(facts).toMatchObject({ at: null, method: null, source: null, arrows: [{ n: null, cases: null, frozen: true }] })
  })

  it.each([
    [{ schema: 'formal-compare/v0' }, 'schema: expected formal-compare/v1'],
    [{ against: '' }, 'against: required'],
    [{ arrows: 'all' }, 'arrows: not [{ from, step, to, cases, frozen }]'],
    [{ arrows: [arrow(1, 'yes')] }, 'arrows: not [{ from, step, to, cases, frozen }]'],
    [{ arrows: [{ ...arrow(1, true), from: '' }] }, 'arrows: not [{ from, step, to, cases, frozen }]'],
    [{ at: 'yesterday' }, 'at: not an instant or null'],
  ])('a record that breaks the contract %j is refused', (patch, problem) => {
    expect(compareFacts(record(patch), 'F-1')).toEqual({ problems: [problem] })
  })

  it('a free-text method is scrubbed of a local home path', () => {
    const { facts } = compareFacts(record({ method: 'see /Users/someone/notes.md' }), 'F-1')
    expect(facts.method).not.toContain('/Users/someone')
  })
})
