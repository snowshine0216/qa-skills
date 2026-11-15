import { describe, expect, it } from 'vitest'
import { genuineness } from '../../lib/metrics/genuineness.mjs'

const defect = (facts = {}, extra = {}) => ({
  id: 'defect:BCIN-1', lane: 'defect',
  facts: { labels: ['ai-discovered'], resolution: null, archived: false, mergedPrs: 0, ...facts },
  verdictOverride: null, ...extra,
})

describe('genuineness (METRICS-CATALOG §6, first matching rule wins)', () => {
  it.each([
    ['1. owner correction wins over everything', defect({ resolution: 'Done', mergedPrs: 2 }, { verdictOverride: 'not-real' }), 'not-real'],
    ['1. owner can confirm an unconfirmed defect', defect({ resolution: 'Done' }, { verdictOverride: 'real' }), 'real'],
    ['2. Done with a merged PR naming the key is real', defect({ resolution: 'Done', mergedPrs: 1 }), 'real'],
    ['2. Done with ai-verify-pass is real', defect({ resolution: 'Done', labels: ['ai-discovered', 'ai-verify-pass'] }), 'real'],
    ['2. legacy ai-fix-confirmation counts as verified', defect({ resolution: 'Done', labels: ['ai-filed', 'ai-fix-confirmation'] }), 'real'],
    ['2. archived but with a merged PR is still real (rule 2 before rule 4)', defect({ archived: true, mergedPrs: 1 }), 'real'],
    ['3. Duplicate is not real', defect({ resolution: 'Duplicate' }), 'not-real'],
    ['3. Not Reproducible is not real', defect({ resolution: 'Not Reproducible' }), 'not-real'],
    ['4. archived without evidence is not real', defect({ archived: true, resolution: 'Done' }), 'not-real'],
    ['5. Done with no evidence is unconfirmed (review queue)', defect({ resolution: 'Done' }), 'unconfirmed'],
    ['5. Will Not Fix without evidence is unconfirmed', defect({ resolution: 'Will Not Fix' }), 'unconfirmed'],
    ['5. conflict: Will Not Fix + verified goes to the queue, never auto-resolved', defect({ resolution: 'Will Not Fix', labels: ['ai-discovered', 'ai-verify-pass'] }), 'unconfirmed'],
    ['6. unresolved is pending', defect({ resolution: null }), 'pending'],
    ['6. unresolved with a merged PR is still pending until resolved', defect({ resolution: null, mergedPrs: 1 }), 'pending'],
  ])('%s', (_name, row, expected) => {
    expect(genuineness(row)).toBe(expected)
  })
})
