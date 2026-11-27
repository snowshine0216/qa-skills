import { describe, expect, it } from 'vitest'
import { featureGroups } from '../../../ui/js/render/recordGroups.js'

const rec = (key, costUsd, path) => ({ key, costUsd, path })

describe('featureGroups', () => {
  it('groups records by feature key, the biggest known spend first, the no-key group last', () => {
    const groups = featureGroups([rec('A', 1, 'a1'), rec(null, 50, 'n1'), rec('B', 5, 'b1'), rec('A', 2, 'a2')])
    expect(groups.map((g) => g.key)).toEqual(['B', 'A', null])
    expect(groups[1]).toMatchObject({ key: 'A', usd: 3, k: 2, n: 2 })
    expect(groups[1].records.map((r) => r.path)).toEqual(['a1', 'a2'])
  })

  it('a record with no cost adds nothing to the sum and lowers k; a group with no known cost has usd null', () => {
    const [a, b] = featureGroups([rec('A', 4, 'a1'), rec('A', null, 'a2'), rec('B', null, 'b1')])
    expect(a).toMatchObject({ key: 'A', usd: 4, k: 1, n: 2 })
    expect(b).toMatchObject({ key: 'B', usd: null, k: 0, n: 1 })
  })

  it('does not change its input', () => {
    const records = Object.freeze([rec('B', 1, 'b'), rec('A', 2, 'a')])
    featureGroups(records)
    expect(records.map((r) => r.key)).toEqual(['B', 'A'])
  })
})
