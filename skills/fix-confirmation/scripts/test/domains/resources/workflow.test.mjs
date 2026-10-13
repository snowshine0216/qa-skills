import { expect, test } from 'vitest'
import { runFixConfirmationWithResources } from '../../../lib/domains/resources/workflow.mjs'
import { input, setup } from '../confirmation/fixtures.mjs'
import { resources } from '../../../../../../lib/q4-workflow/tests/resources/fixtures.mjs'

// Additive wrapper delegates the existing highest FC seam and the real store.
test('FC automatically saves all-actor logs and raw failed/missing meter units for public detail', async () => {
  const dependencies = setup()
  const supplied = { ...input(), resources: resources() }
  const result = await runFixConfirmationWithResources(supplied, dependencies)
  expect(result.exitCode).toBe(0)
  expect(result.resources?.effort).toMatchObject({ personMinutes: 12, status: 'partial' })
  expect(result.resources?.usage.units.map(unit => unit.identity)).toEqual(['trace-one/call-parent', 'trace-one/call-missing'])
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.usage.envelope.meters[0].records[0].lifecycle).toBe('failed')
})

test('interrupted and resumed failed FC retain both attempt resource scopes without multiplying work or dropping negative calls', async () => {
  const dependencies = setup(), firstData = resources()
  const interrupted = await runFixConfirmationWithResources({ ...input(), resources: firstData }, {
    ...dependencies, executor: async () => { throw Object.assign(new Error('Interrupted fixture'), { name: 'AbortError' }) } })
  expect(interrupted).toMatchObject({ exitCode: 3, lifecycle: 'interrupted', verdict: null })
  const secondData = resources()
  secondData.sourceId = 'log-two'
  secondData.effort = secondData.effort.map(entry => ({ ...entry, sourceId: 'log-two', attemptId: 'attempt-two' }))
  secondData.meters[0].sourceId = 'trace-two'
  const resumed = await runFixConfirmationWithResources({ apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true,
    sourceKey: 'resumed:case-1', resume: { workId: interrupted.workId, revisionId: interrupted.revisionId, digest: interrupted.snapshotDigest },
    resources: secondData }, { ...dependencies, executor: async check => ({ ...(await dependencies.executor(check)), status: 'fail', observed: 'Prompt still fails' }) })
  expect(resumed).toMatchObject({ exitCode: 0, workId: interrupted.workId, attemptCount: 2, verdict: 'failed' })
  expect(resumed.resources.effort.personMinutes).toBe(24)
  expect(resumed.resources.usage.units).toHaveLength(4)
  const readback = await dependencies.store.read(resumed.workId)
  expect(readback.snapshot.attempts.map(attempt => attempt.lifecycle)).toEqual(['interrupted', 'completed'])
  expect(readback.snapshot.attempts[0].usage.envelope).toEqual(firstData)
})
