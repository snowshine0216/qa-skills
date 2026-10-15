import { expect, test } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied } from './fixtures.mjs'

test('exact replay appends nothing, changed containment conflicts, and compatible continuation retains one work', async () => {
  const deps = setup(), source = supplied([await resolvedFix(1), await resolvedFix(2)])
  const dependencies = { ...deps, containmentSource: { read: async () => source } }
  const first = await runContainmentConfirmation(input(), dependencies)
  const before = await deps.store.read(first.workId)
  const replay = await runContainmentConfirmation(input(), dependencies)
  expect(replay.save.replay).toBe(true)
  expect((await deps.store.read(first.workId)).history).toEqual(before.history)
  const imported = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => first.containment } })
  expect(imported.save.replay).toBe(true)
  expect((await deps.store.read(first.workId)).history).toEqual(before.history)
  const changed = structuredClone(source); changed.receipt.asOf = '2026-10-13T10:00:00+08:00'
  const conflict = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => changed } })
  expect(conflict).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT', reconciliation: { required: true } })
  let latest = first
  for (const attempt of [2, 3]) {
    latest = await runContainmentConfirmation({ apiVersion: 'q4-workflow/v1', sourceKey: 'attempt-' + attempt,
      actor: 'operator', permitted: true, resume: { workId: latest.workId, revisionId: latest.revisionId, digest: latest.snapshotDigest } }, deps)
    expect(latest).toMatchObject({ exitCode: 0, workId: 'work-one', attemptCount: attempt })
    expect(latest.containment.sourceDigest).toBe(first.containment.sourceDigest)
  }
  expect((await deps.store.read(first.workId)).snapshot.trackedFixes).toEqual(input().trackedFixes)
})

test('changed target creates related work without inheriting an old applicable containment snapshot', async () => {
  const deps = setup(), source = supplied([await resolvedFix(1)])
  const first = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => source } })
  const second = await runContainmentConfirmation({ apiVersion: 'q4-workflow/v1', sourceKey: 'changed-target', actor: 'operator', permitted: true,
    resume: { workId: first.workId, revisionId: first.revisionId, digest: first.snapshotDigest },
    changes: { target: { ...input().target, artifact: 'image-100' } } }, deps)
  expect(second.workId).not.toBe(first.workId)
  expect(second).toMatchObject({ verdict: 'inconclusive', containmentPersistence: 'not-attached',
    containment: { receipt: { status: 'not-read' }, fixes: [] } })
  expect((await deps.store.read(first.workId)).snapshot.containment.fixes[0].delivery.state).toBe('built')
  expect((await deps.store.read(second.workId)).snapshot).not.toHaveProperty('containment')
  expect((await deps.store.read(second.workId)).snapshot.jiraKey).toBe('TEST-1')
})
