import { expect, test } from 'vitest'
import { readBothCompletely } from '../../lib/ai-labels/membership.mjs'
const source = (sourceId, status) => ({ definition: { sourceId }, read: { status } })
test('existing both-source completeness predicate preserves writer semantics and immutable arguments', () => {
  const sources = [source('ai-labels', 'complete'), source('ai-label-candidates', 'complete')]
  const before = structuredClone(sources)
  expect(readBothCompletely(sources)).toBe(true)
  for (const status of ['partial','failed','unknown']) expect(readBothCompletely([sources[0], source('ai-label-candidates', status)])).toBe(false)
  expect(readBothCompletely(sources.slice(0, 1))).toBe(false)
  expect(readBothCompletely([])).toBe(false)
  expect(sources).toEqual(before)
})
