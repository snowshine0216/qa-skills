import { describe, it, expect } from 'vitest'
import { BLOCKER_CATEGORIES, validateAssessments, summarizeAssessments } from '../../lib/pilot/assessments.mjs'

const SAMPLE = ['A-1', 'B-2', 'C-3']
const ok = (key) => ({ key, testable: true, category: null, reason: 'fix in env, clear repro', evidence: ['inclusion: VERIFY'] })
const no = (key, category = 'missing-repro') => ({ key, testable: false, category, reason: 'no steps', evidence: ['description is empty'] })

describe('BLOCKER_CATEGORIES', () => {
  it('is the fixed list', () => {
    expect(BLOCKER_CATEGORIES).toEqual(['env-not-configured', 'fix-not-in-env', 'inclusion-unknown', 'missing-repro', 'missing-env-or-data', 'missing-credentials', 'unsupported-surface', 'other'])
  })
})

describe('validateAssessments', () => {
  it('accepts one valid entry per sampled key', () => {
    expect(validateAssessments(SAMPLE, [ok('A-1'), no('B-2'), no('C-3', 'other')])).toEqual([])
  })
  it('names missing, extra and duplicate keys', () => {
    const errs = validateAssessments(SAMPLE, [ok('A-1'), ok('A-1'), ok('Z-9')])
    expect(errs).toEqual(expect.arrayContaining(['B-2: not assessed', 'C-3: not assessed', 'Z-9: not in the sample', 'A-1: assessed more than once']))
  })
  it('requires a known category only when not testable', () => {
    expect(validateAssessments(['A-1'], [no('A-1', 'nope')])).toEqual(['A-1: category must be one of ' + BLOCKER_CATEGORIES.join(', ')])
    expect(validateAssessments(['A-1'], [{ ...no('A-1'), category: null }])[0]).toMatch(/category/)
    expect(validateAssessments(['A-1'], [{ ...ok('A-1'), category: 'other' }])).toEqual(['A-1: a testable defect has category null'])
  })
  it('requires a boolean testable, a reason and evidence', () => {
    expect(validateAssessments(['A-1'], [{ ...ok('A-1'), testable: 'yes' }])).toEqual(['A-1: testable must be true or false'])
    expect(validateAssessments(['A-1'], [{ ...ok('A-1'), reason: '  ' }])).toEqual(['A-1: reason is empty'])
    expect(validateAssessments(['A-1'], [{ ...ok('A-1'), evidence: [] }])).toEqual(['A-1: evidence needs at least one entry'])
    expect(validateAssessments(['A-1'], [{ ...ok('A-1'), evidence: [''] }])).toEqual(['A-1: evidence needs at least one entry'])
  })
  it('rejects a non-array or non-object entry', () => {
    expect(validateAssessments(SAMPLE, { a: 1 })).toEqual(['assessments.json must be a JSON array'])
    expect(validateAssessments(['A-1'], [null])).toEqual(expect.arrayContaining(['entry 1: not an object']))
  })
})

describe('summarizeAssessments', () => {
  it('tallies testable and each blocker category, in sample order', () => {
    const s = summarizeAssessments(SAMPLE, [no('C-3'), ok('A-1'), no('B-2')])
    expect(s).toEqual({
      sampled: 3,
      testable: 1,
      notTestable: 2,
      byCategory: { 'missing-repro': 2 },
      rows: [
        { key: 'A-1', testable: true, category: null, reason: 'fix in env, clear repro' },
        { key: 'B-2', testable: false, category: 'missing-repro', reason: 'no steps' },
        { key: 'C-3', testable: false, category: 'missing-repro', reason: 'no steps' },
      ],
    })
  })
})
