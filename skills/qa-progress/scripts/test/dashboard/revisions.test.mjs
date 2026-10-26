import { it, expect } from 'vitest'
import { currentItems } from '../../lib/dashboard/revisions.mjs'
it('preserves agreed event/creation facts while exposing conflicting labels and observation order', () => {
  const base = { id: 'issue', key: 'SYN-1', stream: 'feature-testing', kind: 'jira-defect', title: 'Issue',
    eventTime: '2026-10-23T00:00:00Z', sourceRef: 'https://example.atlassian.net/browse/SYN-1' }
  const [item] = currentItems([{ ...base, observedAt: null, metadata: { createdAt: base.eventTime, labels: [] } },
    { ...base, observedAt: '2026-10-26T00:00:00Z', metadata: { createdAt: base.eventTime, labels: ['ai-discovered'] } }])
  expect(item.revisionStatus).toBe('ambiguous')
  expect(item.eventTime).toBe(base.eventTime)
  expect(item.metadata.createdAt).toBe(base.eventTime)
  expect(item.metadata.labels).toBeUndefined()
  expect(item.revisions).toHaveLength(2)
})
it('joins legacy key-only membership to one exact provider issue ID and retains source aliases', () => {
  const base = { key: 'SYN-1', stream: 'rca', kind: 'rca-candidate', eventTime: null,
    sourceRef: 'https://example.atlassian.net/browse/SYN-1' }
  const rows = [{ ...base, id: 'legacy:SYN-1', observedAt: '2026-10-25T00:00:00Z', metadata: {} },
    { ...base, id: 'jira:123', observedAt: '2026-10-26T00:00:00Z', metadata: { issueId: '123' } }]
  const items = currentItems(rows)
  expect(items).toHaveLength(1)
  expect(items[0].revisions).toHaveLength(2)
  expect(items[0].aliases).toContain('legacy:SYN-1')
  expect(currentItems([...rows, { ...rows[1], id: 'jira:999', metadata: { issueId: '999' } }]).every(item => item.identityStatus === 'ambiguous')).toBe(true)
})
