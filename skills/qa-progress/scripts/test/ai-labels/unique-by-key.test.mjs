import { expect, test } from 'vitest'
import { uniqueByKey } from '../../lib/inventory/unique.mjs'

// T13-10 review NB2: one shared helper for the AI-close and AI-label projections and the AI-label union.
test('T13-10 uniqueByKey keeps the first issue of each key, in order', () => {
  const issues = [{ key: 'SYN-2', id: 'a' }, { key: 'SYN-1', id: 'b' }, { key: 'SYN-2', id: 'c' }, { key: 'SYN-3', id: 'd' }, { key: 'SYN-1', id: 'e' }]
  expect(uniqueByKey(issues).map(issue => issue.id)).toEqual(['a', 'b', 'd'])
  expect(uniqueByKey([])).toEqual([])
})
