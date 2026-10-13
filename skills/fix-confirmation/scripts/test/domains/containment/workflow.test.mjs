import { expect, test, vi } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied, fixId } from './fixtures.mjs'

test('two root fixes and all terminal matches survive one actual saved FC closeout', async () => {
  const deps = setup(), fixes = await Promise.all([resolvedFix(1), resolvedFix(2)])
  fixes[0].resolved.terminal.targets[0].matches[0].retained = false
  const source = supplied(fixes)
  const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => source } })
  expect(result).toMatchObject({ exitCode: 0, workId: 'work-one', attemptCount: 1, verdict: 'confirmed', review: { state: 'pending' } })
  const saved = await deps.store.read(result.workId)
  expect(saved.snapshot.trackedFixes).toEqual([fixId(1), fixId(2)])
  expect(saved.snapshot.containment.fixes.map(fix => fix.id)).toEqual([fixId(1), fixId(2)])
  expect(saved.snapshot.containment.fixes[0].resolved.terminal.targets[0].matches.map(match => [match.number, match.result]))
    .toEqual([[10, 'SUCCESS'], [11, 'RUNNING'], [12, 'FAILURE']])
  expect(saved.snapshot.containment.fixes[0].resolved.terminal.targets[0].matches[0].retained).toBe(false)
  expect(saved.snapshot.containment.receipt).toEqual(source.receipt)
  expect(result.containment).toEqual(saved.snapshot.containment)
})

test('Built-only evidence remains inconclusive and partial required targets never establish Built', async () => {
  const deps = setup(), source = supplied([await resolvedFix(1), await resolvedFix(2, { missingImage: true })], 'partial')
  const result = await runContainmentConfirmation(input(), { ...deps, executor: async () => ({ status: 'not-run' }),
    containmentSource: { read: async () => source } })
  expect(result).toMatchObject({ verdict: 'inconclusive', review: { state: 'pending' },
    containment: { receipt: { status: 'partial' } } })
  expect(result.containment.fixes.map(fix => fix.delivery.state)).toEqual(['built', 'not-built'])
  expect(result.containment.fixes[0].delivery).toMatchObject({ authority: 'fix-tracker', behavioralSuccess: false })
  const saved = await deps.store.read(result.workId)
  expect(saved.snapshot.containment.fixes[1].delivery).toMatchObject({ state: 'not-built' })
  expect(saved.snapshot).not.toHaveProperty('customerRecovery')
  expect(saved.snapshot).not.toHaveProperty('substantiveProgress')
  expect(saved.snapshot).not.toHaveProperty('releaseAuthority')
})

test('independent exact-target behavioral checks proceed with absent or failed optional containment', async () => {
  for (const containmentSource of [undefined, { read: async () => { throw new Error('reader unavailable') } }]) {
    const deps = setup(), executor = vi.fn(deps.executor)
    const result = await runContainmentConfirmation(input(), { ...deps, executor, containmentSource })
    expect(result).toMatchObject({ exitCode: 0, verdict: 'confirmed', review: { state: 'pending' }, save: { verified: true } })
    expect(executor).toHaveBeenCalledTimes(2)
    expect(['not-read', 'failed']).toContain(result.containment.receipt.status)
    expect(result.containment.fixes.every(fix => fix.delivery.state !== 'built')).toBe(true)
    expect((await deps.store.read(result.workId)).snapshot.containment.receipt.status).toBe(result.containment.receipt.status)
  }
})
