import { it, expect } from 'vitest'
import { currentItems } from '../../lib/dashboard/revisions.mjs'
import { JIRA_SITE } from '../../lib/sources/definitions.mjs'
const sourceRows = () => [{ id: 'legacy:SYN-1', stream: 'rca', kind: 'rca-candidate', key: 'SYN-1', title: 'Old snapshot', eventTime: null,
  observedAt: '2026-10-25T00:00:00Z', sourceRef: `https://${JIRA_SITE}/browse/SYN-1`, metadata: {} },
{ id: 'issue:123', stream: 'rca', kind: 'rca-candidate', key: 'SYN-1', title: 'Live snapshot', eventTime: null,
  sourceId: 'rca-candidates', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'output/candidate-run/source/snapshot.json',
  metadata: { issueId: '123', logicalId: 'jira:123' } }]
it('uses the RCA provider contract rather than the acquisition evidence location', () => {
  const rows = sourceRows(), before = JSON.stringify(rows)
  const items = currentItems(rows)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ title: 'Live snapshot', metadata: { issueId: '123' }, aliases: ['legacy:SYN-1', 'issue:123'] })
  expect(items[0].revisions.map(item => item.sourceRef)).toEqual(rows.map(item => item.sourceRef))
  expect(JSON.stringify(rows)).toBe(before)
})
it('keeps explicit different providers and conflicting immutable IDs separate', () => {
  const rows = sourceRows()
  expect(currentItems([...rows, { ...rows[1], metadata: { issueId: '123', provider: 'other.atlassian.net' } }])).toHaveLength(2)
  expect(currentItems([...rows, { ...rows[1], sourceRef: 'https://other.atlassian.net/browse/SYN-1' }])).toHaveLength(2)
  expect(currentItems([...rows, { ...rows[1], id: 'issue:999', metadata: { issueId: '999' } }]).every(item => item.identityStatus === 'ambiguous')).toBe(true)
})
it('does not treat hosted or file acquisition evidence as the known RCA entity provider', () => {
  for (const sourceRef of ['file:///retained/acquisition.json', 'https://evidence.example.test/captures/snapshot.json']) {
    const rows = sourceRows()
    rows[1] = { ...rows[1], sourceRef }
    expect(currentItems(rows)).toHaveLength(1)
  }
})
