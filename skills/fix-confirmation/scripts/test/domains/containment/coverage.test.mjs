import { expect, test } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied } from './fixtures.mjs'

test('read statuses, empty coverage, unknown applicability and invalid source digests remain explicit', async () => {
  for (const status of ['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable']) {
    const deps = setup(), source = supplied([], status)
    source.receipt.reason = 'Source-declared route inapplicability or coverage limit'
    const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => source } })
    expect(result.containment.receipt).toEqual(source.receipt)
    expect(result.containment.missingFixes).toEqual(input().trackedFixes)
    expect(result.containment.fixes).toEqual([])
  }
  const fix = await resolvedFix(1); fix.applicability.state = 'unknown'
  const deps = setup(), unknown = await runContainmentConfirmation(input(),
    { ...deps, containmentSource: { read: async () => supplied([fix]) } })
  expect(unknown.containment.fixes[0]).toMatchObject({ binding: { state: 'unknown' }, delivery: { state: 'unknown' } })
  const invalid = supplied([await resolvedFix(1)]); invalid.receipt.snapshotDigest = '0'.repeat(64)
  const second = setup(), invalidResult = await runContainmentConfirmation(input(),
    { ...second, containmentSource: { read: async () => invalid } })
  expect(invalidResult.containment).toMatchObject({ receipt: { status: 'failed' }, fixes: [] })
})

test('denied snapshots cannot establish Built and malformed owning entries become failed optional reads', async () => {
  const deps = setup(), denied = supplied([await resolvedFix(1)], 'denied')
  const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => denied } })
  expect(result.containment.fixes[0].delivery.state).toBe('unknown')
  const second = setup(), malformed = await runContainmentConfirmation(input(),
    { ...second, containmentSource: { read: async () => supplied([null]) } })
  expect(malformed).toMatchObject({ verdict: 'confirmed', containment: { receipt: { status: 'failed' }, fixes: [] } })
})

test('duplicate root snapshots remain one tracked fix and conflicting snapshots stay visible without Built', async () => {
  const fix = await resolvedFix(1), deps = setup(), same = supplied([fix, structuredClone(fix)])
  const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => same } })
  expect(result.containment.fixes).toHaveLength(1)
  const other = structuredClone(fix); other.applicability.target = { ...other.applicability.target, artifact: 'other-build' }
  const next = setup(), conflict = await runContainmentConfirmation(input(),
    { ...next, containmentSource: { read: async () => supplied([fix, other]) } })
  expect(conflict.containment.fixes).toHaveLength(1)
  expect(conflict.containment.fixes[0]).toMatchObject({ binding: { state: 'conflict' }, delivery: { state: 'unknown' } })
  expect(conflict.containment.fixes[0].competingRecords).toEqual([fix, other])
  expect((await next.store.read(conflict.workId)).snapshot.containment.fixes[0].competingRecords).toEqual([fix, other])
})

test('a complete non-owning source cannot establish delivery Built', async () => {
  const deps = setup(), source = supplied([await resolvedFix(1)]); source.receipt.kind = 'agent-summary'
  const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => source } })
  expect(result.containment.fixes[0].delivery.state).toBe('unknown')
  expect(result.containment.fixes[0].resolved).toEqual(source.fixes[0].resolved)
})
