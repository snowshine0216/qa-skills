import { expect, test, vi } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied, observation } from './fixtures.mjs'

test('invalid public input never reads optional sources and unavailable store dependencies are structured', async () => {
  const read = vi.fn(async () => supplied([]))
  expect(await runContainmentConfirmation(null, { containmentSource: { read } })).toMatchObject({ exitCode: 1, error: 'UNSUPPORTED_SCHEMA' })
  expect(read).not.toHaveBeenCalled()
  expect(await runContainmentConfirmation(input())).toMatchObject({ exitCode: 2, save: { verified: false } })
})

test('negative checks and write failure preserve containment without claiming saved or reviewed success', async () => {
  const deps = setup(), source = supplied([await resolvedFix(1)])
  const result = await runContainmentConfirmation(input(), { ...deps,
    executor: async check => observation(check, check.id === 'repro' ? 'fail' : 'not-run'), containmentSource: { read: async () => source } })
  expect(result).toMatchObject({ verdict: 'failed', review: { state: 'pending' } })
  expect((await deps.store.read(result.workId)).snapshot.containment.fixes[0].delivery.state).toBe('built')
  const failing = await runContainmentConfirmation(input(), { ...deps,
    store: { read: async () => null, append: async () => { throw new Error('Store unavailable') } },
    containmentSource: { read: async () => source } })
  expect(failing).toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false },
    export: { disposition: 'pending-import', snapshot: { containment: { fixes: [{ id: source.fixes[0].id }] } } } })
  expect(failing.containmentPersistence).toBe('unsaved')
})

test('tracked-fix identity input and untrusted runtime projection fields are rejected before reading', async () => {
  for (const changes of [{ trackedFixes: 'mstr-kiai/web-dossier#1' }, { trackedFixes: ['not-a-root-pr'] },
    { containment: { fixes: [], receipt: { status: 'complete' } } }]) {
    const deps = setup(), read = vi.fn(async () => supplied([]))
    const result = await runContainmentConfirmation({ ...input(), ...changes }, { ...deps, containmentSource: { read } })
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
    expect(read).not.toHaveBeenCalled()
  }
})
