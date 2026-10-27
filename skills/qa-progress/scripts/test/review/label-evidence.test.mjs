import { it, expect } from 'vitest'
import { currentItems } from '../../lib/dashboard/revisions.mjs'
import { reviewItems } from '../../lib/review/items.mjs'
const base = { id: 'feature-jira:BCIN-10455', key: 'BCIN-10455', stream: 'feature-testing', kind: 'jira-defect',
  title: 'Clear Derived Element', eventTime: '2026-10-25T02:19:32.148-0400', sourceRef: 'https://strategyagile.atlassian.net/browse/BCIN-10455' }
export const ambiguousLabels = [{ ...base, observedAt: null, metadata: { observedDate: '2026-10-26', labels: [], feature: 'BCIN-152', humanVerdict: null } },
  { ...base, observedAt: '2026-10-26T04:33:17+00:00', sourceId: 'feature-labels-20261026', sourceSha256: 'a'.repeat(64),
    metadata: { labels: ['ai-discovered'], feature: 'BCIN-152', humanVerdict: null, linkageConfidence: 'Owner attested; run/candidate join unresolved' } }]
it('unknown ordering retains positive exact-time label evidence directly without claiming current absence or latest', () => {
  const before = JSON.stringify(ambiguousLabels)
  const [item] = currentItems(ambiguousLabels)
  expect(item.revisionStatus).toBe('ambiguous')
  expect(item.observedAt).toBeNull()
  expect(item.metadata.labels).toBeUndefined()
  expect(item.labelObservations).toMatchObject([{ label: 'ai-discovered', observedAt: '2026-10-26T04:33:17.000Z', sourceId: 'feature-labels-20261026',
    sourceRef: base.sourceRef, qualifier: 'Older snapshot ordering unresolved', feature: 'BCIN-152', humanVerdict: null,
    linkageConfidence: 'Owner attested; run/candidate join unresolved' }])
  expect(JSON.stringify(ambiguousLabels)).toBe(before)
})
it('daily shared projection exposes positive labels independently from human or technical verdicts', () => {
  const [item] = reviewItems({ knownItems: [{ ...ambiguousLabels[1], kind: 'rca-candidate' }] })
  expect(item.labelObservations[0].label).toBe('ai-discovered')
  expect(item.metadata.humanVerdict).toBeNull()
  expect(currentItems([{ ...base, observedAt: null, metadata: { labels: ['ai-discovered'] } }])[0].labelObservations).toEqual([])
})
