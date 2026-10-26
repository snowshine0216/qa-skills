import { expect, test } from 'vitest'
import { candidateRequest } from '../../lib/rca-candidates/request.mjs'
test('candidate selector owns exact Shanghai resolution bounds without requesting customer field values', () => {
  const parsed = candidateRequest({ captureId: 'snapshot-1', from: '2026-10-07', until: '2026-10-25' })
  expect(parsed.definition.query).toBe('project IN (BCFR, BCED, BCDA, BCVE, BCIN) AND issuetype = Defect AND cf[10355] IS NOT EMPTY AND statusCategory = Done AND resolution NOT IN ("Will Not Fix", Duplicate, "Not Reproducible") AND resolved >= "2026-10-06 12:00" AND resolved < "2026-10-24 12:00" ORDER BY id ASC')
  expect(parsed.definition.fields).toEqual(['summary', 'created', 'resolutiondate', 'status', 'resolution'])
  expect(parsed.definition.queryFingerprint).toMatch(/^[a-f0-9]{64}$/)
  expect(candidateRequest({ captureId: 'snapshot-2', from: '2026-10-07', until: '2026-10-25' }).definition.queryFingerprint).toBe(parsed.definition.queryFingerprint)
  expect(candidateRequest({ captureId: 'snapshot-3' }).definition.queryFingerprint).not.toBe(parsed.definition.queryFingerprint)
})
test.each([
  { captureId: '../bad' }, { captureId: 'ok', from: '2026-02-30', until: '2026-10-25' },
  { captureId: 'ok', from: '2026-10-07' }, { captureId: 'ok', observedAt: '2026-10-23T00:00:00Z' },
  { captureId: 'ok', priorSnapshot: { path: '../bad.json', sha256: 'a'.repeat(64) } },
])('invalid request cannot select a path, invalid date or supplied observation time: %j', request => {
  expect(() => candidateRequest(request)).toThrow()
})
