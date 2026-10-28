import { expect, it } from 'vitest'
import { qualifyCoverageClaim } from '../../../lib/dashboard/calendar/coverage-proof.mjs'
import { normalizeSourceCoverage } from '../../../lib/dashboard/calendar/coverage.mjs'

const hash = 'a'.repeat(64)
const expected = { stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  sourceId: 'retained-source' }
const complete = {
  stream: expected.stream, populationKey: expected.populationKey,
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: hash }], gaps: [],
}

const invalidDigests = [null, false, 0, '', 'bad', 'A'.repeat(64), [], [hash], [hash, hash],
  {}, { toString: null }, { toString: 'producer text' }, { valueOf: null, toString: null }]
const invalidPaths = [undefined, null, false, 0, '', [], ['synthetic/proof.json'], {},
  { toString: null }, { valueOf: null, toString: null }]

it.each(invalidDigests.map((sha256, index) => [index, sha256]))(
  '[1151-ADV-P2-DIGEST-COERCION] rejects digest JSON shape %s without throwing',
  (_index, sha256) => {
    const claim = { ...complete, proofRefs: [{ path: 'synthetic/proof.json', sha256 }] }
    expect(qualifyCoverageClaim(claim, expected)).toEqual({
      state: 'qualified', reason: 'COVERAGE_PROOF_REFS_INVALID',
    })
  },
)

it.each(invalidPaths.map((path, index) => [index, path]))(
  '[1151-ADV-P2-DIGEST-COERCION] rejects path JSON shape %s without throwing',
  (_index, path) => {
    const claim = { ...complete, proofRefs: [{ path, sha256: hash }] }
    expect(qualifyCoverageClaim(claim, expected)).toEqual({
      state: 'qualified', reason: 'COVERAGE_PROOF_REFS_INVALID',
    })
  },
)

it.each([
  null, false, 0, 'text', { length: 0 }, [], [null], [[]], [false], [0], ['text'],
  [{}, complete.proofRefs[0]], [complete.proofRefs[0], { sha256: hash }],
])('[1151-ADV-P2-DIGEST-COERCION] rejects malformed proof container/member %#', proofRefs => {
  expect(qualifyCoverageClaim({ ...complete, proofRefs }, expected)).toEqual({
    state: 'qualified', reason: 'COVERAGE_PROOF_REFS_INVALID',
  })
})

it('keeps the valid primitive reference positive and immutable', () => {
  const claim = structuredClone(complete)
  const before = JSON.stringify(claim)
  expect(qualifyCoverageClaim(claim, expected)).toEqual({
    state: 'complete-interval', reason: 'EXHAUSTIVE_INTERVAL_PROVEN',
  })
  expect(JSON.stringify(claim)).toBe(before)
})

it.each([
  ['array digest', [hash]], ['shadow digest', { toString: null }],
  ['array path', ['capture/receipt.json']], ['shadow path', { toString: null }],
])('capture normalization rejects %s through the shared reference predicate', (_name, value) => {
  const receipt = { sourceId: 'ai-verify-pass', parameterVersion: 'ai-verify-pass-query/v1',
    observedAt: '2026-10-28T00:00:00Z', read: 'complete', historicalCoverage: 'partial',
    window: complete.window, hash, path: 'capture/receipt.json', gaps: [] }
  if (_name.includes('digest')) receipt.hash = value
  else receipt.path = value
  expect(normalizeSourceCoverage({ type: 'capture-receipt', capture: {
    schema: 'qa-progress-history-window/v1', knowledgeCutoff: complete.knowledgeCutoff,
    receipts: [receipt],
  } })).toMatchObject({ claims: [], diagnostics: [{ code: 'coverage-contract-unrecognized' }] })
})

it.each([null, false, 0, [], {}, { toString: null }])(
  'capture normalization rejects non-primitive source identity %# without throwing', sourceId => {
    const receipt = { sourceId, parameterVersion: 'ai-verify-pass-query/v1',
      observedAt: '2026-10-28T00:00:00Z', read: 'complete', historicalCoverage: 'partial',
      window: complete.window, hash, path: 'capture/receipt.json', gaps: [] }
    expect(() => normalizeSourceCoverage({ type: 'capture-receipt', capture: {
      schema: 'qa-progress-history-window/v1', knowledgeCutoff: complete.knowledgeCutoff,
      receipts: [receipt],
    } })).not.toThrow()
  },
)
