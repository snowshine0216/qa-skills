import { it, expect } from 'vitest'
import { fixture, json, retirementPath } from './recoveryRetirementFixtures.mjs'
import { recordBlockerResolutionCli } from '../../lib/execution-control/recoveryCli.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
const gate = () => {
  let resolve
  const promise = new Promise(r => { resolve = r })
  return { promise, resolve }
}
const markInput = (f, aux) => ({ runDir: f.runDir, auxId: aux.aux_id, attempt: aux.generation,
  subagent: 'qa-scenario-executor', manifestPath: aux.manifest_path })
const requestInput = (f) => ({ runDir: f.runDir, blockerId: f.id, evidenceFile: f.evidence })
it('booking wins: successor authority publishes while the real actor keeps its allowance', async () => {
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  const entered = gate(), release = gate()
  const booking = markAuxiliaryDispatchedCli({ ...markInput(f, old), _afterBookingInputs: async () => {
    entered.resolve(); await release.promise
  } })
  await entered.promise
  const successor = recordBlockerResolutionCli(requestInput(f))
  release.resolve()
  await booking
  expect((await successor).auxiliary.status).toBe('awaiting_settlement')
  expect(await json(retirementPath(f.runDir, old)).catch(e => e.code)).toBe('ENOENT')
  expect((await readStageDispatches(f.runDir, 'execution')).map(r => r.unit_id)).toEqual([old.aux_id])
})
it('retirement wins: a concurrent booking cannot revive the retired preparation', async () => {
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  const entered = gate(), release = gate()
  const successor = recordBlockerResolutionCli({ ...requestInput(f), _afterRetirement: async () => {
    entered.resolve(); await release.promise
  } })
  await Promise.race([entered.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('retirement hook absent')), 2000))])
  const booking = markAuxiliaryDispatchedCli(markInput(f, old)).then(() => null, e => e)
  release.resolve()
  await successor
  expect((await booking).code).toBe('AUXILIARY_ATTEMPT_NOT_RESERVED')
  expect(await readStageDispatches(f.runDir, 'execution')).toEqual([])
})
