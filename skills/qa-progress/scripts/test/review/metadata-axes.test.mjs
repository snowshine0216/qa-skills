import { test, expect } from 'vitest'
import { reviewItems } from '../../lib/review/items.mjs'
test('preserves explicit source date axes and nulls without turning collection observation into discovery', () => {
  const [item] = reviewItems({ observedAt: '2026-10-26T00:00:00Z', knownItems: [{ kind: 'rca-candidate', key: 'SYN-1', issueId: '123',
    sourceId: 'selector', feature: 'SYN-0', startedAt: '2026-10-23T00:00:00Z', createdAt: '2026-10-24T00:00:00Z',
    discoveredAt: null, verificationAt: null, observedAt: null, metadata: { humanVerdict: null } }] })
  expect(item.observedAt).toBeNull()
  expect(item.metadata).toMatchObject({ issueId: '123', feature: 'SYN-0', startedAt: '2026-10-23T00:00:00Z',
    createdAt: '2026-10-24T00:00:00Z', discoveredAt: null, verificationAt: null, humanVerdict: null })
  expect(item.metadata.logicalId).toContain('123')
})
