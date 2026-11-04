import { expect, it } from 'vitest'
import { publicSource } from '../../../lib/dashboard/calendar/public-sources.mjs'

// M2: /api/calendar no longer ships raw evidence bodies (rttEvidence alone is ~0.6 MB on live data).
// The page never reads them; each body stays byte-exact behind /api/evidence?id=<source>.
const source = () => ({ id: 'jira-rtt:abc', path: 'rtt/evidence/abc.json', sha256: 'a'.repeat(64), evidenceAvailable: true,
  coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [] }, qualification: { claims: [] },
  envelope: { id: 'jira-rtt:abc', type: 'jira-rtt-verification', updatedAt: '2026-11-04T01:57:00Z', observedDate: null,
    window: null, gaps: [{ code: 'g' }], streams: [], inputs: [{ path: 'in.json', sha256: 'b'.repeat(64) }], downloads: [],
    coverage: { claims: [] }, rttEvidence: { observations: [{ key: 'BCIN-1' }] }, prEvidence: { rows: [1] } } })

it('drops every *Evidence body from the envelope and names what was left out', () => {
  const value = publicSource(source())
  expect(Object.keys(value.envelope).filter(key => key.endsWith('Evidence'))).toEqual([])
  expect(value.envelope.omittedBodies).toEqual(['rttEvidence', 'prEvidence'])
})

it('keeps everything the page and the evidence links read', () => {
  const value = publicSource(source())
  const { rttEvidence, prEvidence, ...rest } = source().envelope
  expect(value.envelope).toEqual({ ...rest, omittedBodies: ['rttEvidence', 'prEvidence'] })
  expect({ ...value, envelope: null }).toEqual({ ...source(), envelope: null })
})

it('leaves an envelope without bodies, or a malformed one, untouched', () => {
  const plain = { ...source(), envelope: { id: 'x', inputs: [] } }
  expect(publicSource(plain)).toEqual(plain)
  for (const envelope of [null, 'text', ['a']]) expect(publicSource({ id: 'y', envelope })).toEqual({ id: 'y', envelope })
})

it('never mutates the stored source', () => {
  const original = source()
  const frozen = JSON.stringify(original)
  publicSource(original)
  expect(JSON.stringify(original)).toBe(frozen)
})
