import { describe, expect, it } from 'vitest'
import { expectedSemanticGroups } from '../../lib/campaign/semanticContract.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const exact = rows => ({ status: 'valid', identity, rows })
const rows = [
  { id: 'g-2', kind: 'golden', judges: ['generated-vs-golden'] },
  { id: 'g-1', kind: 'golden', judges: ['generated-vs-golden'] },
  { id: 'd-1', kind: 'defect', judges: ['generated-vs-defects'] },
  { id: 'generated:1', kind: 'generated', judges: [] },
]

describe('semantic contract', () => {
  it('derives canonical judge/run groups only from trusted exact rows', () => {
    const groups = expectedSemanticGroups({ exact: exact(rows), outputRoot: '/output' })
    expect(groups).toHaveLength(4)
    expect(groups.map(group => [group.judge, group.run, group.ids])).toEqual([
      ['generated-vs-golden', 1, ['g-1', 'g-2']], ['generated-vs-defects', 1, ['d-1']],
      ['generated-vs-golden', 2, ['g-1', 'g-2']], ['generated-vs-defects', 2, ['d-1']],
    ])
    expect(groups.every(group => group.destination.startsWith('/output/semantic-archives/'))).toBe(true)
  })

  it('rejects untrusted exact rows and generated judge demands', () => {
    expect(() => expectedSemanticGroups({ exact: { ...exact(rows), status: 'invalid' }, outputRoot: '/output' })).toThrow(/trusted/i)
    expect(() => expectedSemanticGroups({ exact: exact([{ ...rows[3], judges: ['generated-vs-golden'] }]), outputRoot: '/output' })).toThrow(/generated/i)
  })

  it('permits no archives only when trusted exact evidence has no judges', () => {
    expect(expectedSemanticGroups({ exact: exact([{ id: 'generated:1', kind: 'generated', judges: [] }]), outputRoot: '/output' })).toEqual([])
    for (const row of [{ kind: 'golden', judges: ['generated-vs-golden'] }, { id: 'g-1', kind: 'golden', judges: [] }, { id: 'g-1', kind: 'golden', judges: ['generated-vs-defects'] }]) {
      expect(() => expectedSemanticGroups({ exact: exact([row]), outputRoot: '/output' })).toThrow(/exact|judge/i)
    }
  })
})
