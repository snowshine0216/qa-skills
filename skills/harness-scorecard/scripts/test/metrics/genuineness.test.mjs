import { describe, expect, it } from 'vitest'
import { genuineness } from '../../lib/metrics/genuineness.mjs'

const defect = (facts = {}, extra = {}) => ({
  id: 'defect:BCIN-1', lane: 'defect',
  facts: { labels: ['ai-discovered'], resolution: null, archived: false, mergedPrs: 0, ...facts },
  verdictOverride: null, ...extra,
})
const verified = ['ai-discovered', 'ai-verify-pass']

describe('genuineness (SPEC-nft-authentic §4.5, first matching rule wins)', () => {
  it.each([
    ['1. owner correction wins over everything', defect({ resolution: 'Done', mergedPrs: 2 }, { verdictOverride: 'not-real' }), 'not-real'],
    ['1. owner correction wins over Will Not Fix', defect({ resolution: 'Will Not Fix' }, { verdictOverride: 'real' }), 'real'],
    ['2. archived with a merged PR is real', defect({ archived: true, mergedPrs: 1 }), 'real'],
    ['2. archived with ai-verify-pass is real', defect({ archived: true, labels: verified }), 'real'],
    ['2. archived without evidence is not real', defect({ archived: true, resolution: 'Done' }), 'not-real'],
    ['2. archived without evidence is not real even when open', defect({ archived: true }), 'not-real'],
    ['3. Will Not Fix + verified goes to the queue, never auto-resolved', defect({ resolution: 'Will Not Fix', labels: verified }), 'unconfirmed'],
    ['3. Will Not Fix + merged PR goes to the queue', defect({ resolution: 'Will Not Fix', mergedPrs: 1 }), 'unconfirmed'],
    ["3. Won't Fix spelling + legacy ai-fix-confirmation goes to the queue", defect({ resolution: "Won't Fix", labels: ['ai-filed', 'ai-fix-confirmation'] }), 'unconfirmed'],
    ['4. Will Not Fix without evidence is not real', defect({ resolution: 'Will Not Fix' }), 'not-real'],
    ["4. Won't Fix spelling without evidence is not real", defect({ resolution: "Won't Fix" }), 'not-real'],
    ['5. open (unresolved) is real, not pending', defect({ resolution: null }), 'real'],
    ['5. open with a merged PR is real', defect({ resolution: null, mergedPrs: 1 }), 'real'],
    ['5. Done with no evidence is real', defect({ resolution: 'Done' }), 'real'],
    ['5. Done with a merged PR is real', defect({ resolution: 'Done', mergedPrs: 1 }), 'real'],
    ['5. Duplicate is real', defect({ resolution: 'Duplicate' }), 'real'],
    ['5. Not Reproducible is real', defect({ resolution: 'Not Reproducible' }), 'real'],
    ['5. any other resolution is real', defect({ resolution: 'Cannot Reproduce' }), 'real'],
  ])('%s', (_name, row, expected) => {
    expect(genuineness(row)).toBe(expected)
  })

  it('never returns pending', () => {
    const rows = [null, 'Done', 'Duplicate', 'Will Not Fix'].map((resolution) => defect({ resolution }))
    expect(rows.map(genuineness)).not.toContain('pending')
  })
})
