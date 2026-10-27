import { expect, test } from 'vitest'
import { candidateSnapshot } from '../../lib/rca-candidates/snapshot.mjs'
import { candidateRequest } from '../../lib/rca-candidates/request.mjs'
const parsed = candidateRequest({ captureId: 'a' })
const issue = (id, key = `SYN-${id}`) => ({ id, key, fields: { summary: 'Synthetic candidate',
  created: '2026-10-01T08:00:00.000+0000', resolutiondate: '2026-10-08T08:00:00.000+0000',
  status: { name: 'Done' }, resolution: { name: 'Fixed' }, customfield_10355: 'DO NOT RETAIN', comment: 'DO NOT RETAIN' } })
const build = (issues, prior = null, extra = {}) => candidateSnapshot({ ...parsed, search: { status: 'complete',
  terminalReached: true, issues, pages: [{ index: 0, issueCount: issues.length, responseDigest: 'a'.repeat(64), terminal: true }] },
  observedAt: '2026-10-26T00:00:00Z', generatedAt: '2026-10-26T00:00:01Z', sourceRef: 'output/snapshot.json', prior,
  priorRef: prior ? { path: 'output/prior.json', sha256: 'b'.repeat(64) } : null, ...extra })
test('allowlisted snapshot isolates malformed inputs and preserves unknown stages and source timestamp spelling', () => {
  const snapshot = build([issue('1'), { key: 'SYN-2', fields: {} }])
  expect(snapshot.items).toHaveLength(1)
  expect(snapshot.items[0]).toMatchObject({ id: 'rca-candidate:1', eventTime: null, outcome: null,
    metadata: { issueId: '1', createdAt: '2026-10-01T08:00:00.000+0000', stage: 'unrecorded', currentMembership: true } })
  expect(snapshot.coverage.status).toBe('partial')
  expect(snapshot.stageTotals.posted).toBeNull()
  expect(JSON.stringify(snapshot)).not.toContain('DO NOT RETAIN')
})
test('complete A→B→A revisions preserve re-key aliases and emit departures by immutable issue ID', () => {
  const first = build([issue('1')])
  const second = build([issue('2')], first)
  expect(second.items.find(item => item.metadata.issueId === '1')).toMatchObject({ reason: 'no-longer-current-selector-match', metadata: { currentMembership: false } })
  const third = build([issue('1', 'MOVED-3')], second)
  expect(third.items.find(item => item.metadata.issueId === '1')).toMatchObject({ key: 'MOVED-3', metadata: {
    currentMembership: true, aliases: ['MOVED-3', 'SYN-1'] } })
  expect(third.items.find(item => item.metadata.issueId === '2').metadata.currentMembership).toBe(false)
})
test('partial reads preserve prior current membership and last-good provenance without departures', () => {
  const first = build([issue('1')])
  const partial = build([issue('2')], first, { search: { status: 'partial', terminalReached: false, issues: [issue('2')], pages: [] } })
  expect(partial.coverage.status).toBe('partial')
  expect(partial.items.filter(item => item.metadata.currentMembership)).toHaveLength(2)
  expect(partial.lastGoodSnapshot).toEqual({ path: 'output/prior.json', sha256: 'b'.repeat(64) })
  expect(partial.items.find(item => item.metadata.issueId === '1').observedAt).toBe(first.observedAt)
})
test('different selector windows cannot generate false departures', () => {
  const first = build([issue('1')])
  const second = build([], first, { definition: { ...parsed.definition, queryFingerprint: 'different' } })
  expect(second.items).toEqual([])
  expect(second.gaps).toContainEqual(expect.objectContaining({ code: 'prior-query-incomparable' }))
})
test('query scope changes preserve immutable-identity aliases without carrying incomparable membership', () => {
  const first = build([issue('1'), issue('2')])
  const second = build([issue('1', 'MOVED-3')], first, { definition: { ...parsed.definition, queryFingerprint: 'different' } })
  expect(second.items).toHaveLength(1)
  expect(second.items[0].metadata.aliases).toEqual(['MOVED-3', 'SYN-1'])
  expect(second.items.some(item => item.metadata.currentMembership === false)).toBe(false)
})
