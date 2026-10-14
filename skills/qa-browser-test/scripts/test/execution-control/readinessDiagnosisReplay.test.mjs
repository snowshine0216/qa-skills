import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { advanceExecutionControl } from '../../lib/dispatch-control/executionControlAdvance.mjs'
import { assertUnitAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { auxiliaryIdentity } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { ticks } from '../dispatch-control/diagnosisRestartFixtures.mjs'
import { readinessDiagnosisFixture, finishReadiness, readReservation, observedAt, advanceRestart, scope } from './readinessDiagnosisFixtures.mjs'

describe('readiness diagnosis prerequisite identity', () => {
  it.each(['_afterControlTick', '_afterAuxiliaryPrepared'])(
    'recovers P1 diagnosis after %s despite P2 passing at the same scope and epoch', async (hook) => {
      const { runDir, second, deadline } = await readinessDiagnosisFixture()
      expect(advanceRestart(runDir, hook).status).toBe(73)
      const original = (await ticks(runDir)).at(-1).auxiliary_requests.find((request) => request.reason === 'readiness_failed')
      const identity = { aux_id: auxiliaryIdentity(original), generation: 1 }
      const before = hook === '_afterAuxiliaryPrepared' ? await readReservation(runDir, identity) : null
      await finishReadiness(runDir, second, 'passed')

      const restarted = advanceRestart(runDir)

      expect(restarted.status, restarted.stderr).toBe(0)
      expect(restarted.result.work_ready).toHaveLength(1)
      expect(restarted.result.auxiliary_requests).toEqual([original])
      expect(original).toMatchObject({ reason: 'readiness_failed', prerequisite_id: 'P1',
        parent_planned_ids: ['A'], request_id: 'control-4cbea56b3bb53283792606a2',
        proposal_digest: 'df9364f2ea72f780981a3eb041ffe28d9e3373db2550cb4f6f288ee96dab6742' })
      expect(restarted.result.work_ready[0]).toMatchObject({ ...identity,
        request_id: original.request_id, proposal_digest: original.proposal_digest })
      const reservation = await readReservation(runDir, identity)
      expect(JSON.parse(reservation)).toMatchObject({ deadline,
        budget_provenance: { reserved_active_seconds: 300 } })
      if (before) expect(reservation).toBe(before)
      await expect(assertUnitAdmission(runDir, 'A')).rejects.toThrow('PREREQUISITE_HELD')
      await expect(assertUnitAdmission(runDir, 'B')).resolves.toBeUndefined()
      await expect(assertUnitAdmission(runDir, 'D')).resolves.toBeUndefined()
      expect(restarted.result.decisions).toContainEqual(expect.objectContaining({
        unit_id: 'D', decision: 'continue' }))
      expect((await advanceExecutionControl({ runDir, observedAt })).work_ready[0])
        .toMatchObject(identity)
      expect(await readReservation(runDir, identity)).toBe(reservation)
      const work = restarted.result.work_ready[0]
      await markAuxiliaryDispatchedCli({ runDir, auxId: work.aux_id, attempt: work.generation,
        subagent: 'qa-scenario-executor', manifestPath: work.manifest_path })
      expect(advanceRestart(runDir).result.work_ready).toEqual([])
      expect(advanceRestart(runDir).result.work_ready).toEqual([])
      expect((await readStageDispatches(runDir, 'execution'))
        .filter((row) => row.unit_id === work.aux_id)).toHaveLength(1)
      expect(JSON.parse(await readReservation(runDir, identity)))
        .toMatchObject({ deadline, budget_provenance: { reserved_active_seconds: 300 } })
    })

  it('suppresses pending diagnosis when P1 itself has exact current readiness restoration', async () => {
    const { runDir, second, digest } = await readinessDiagnosisFixture()
    expect(advanceRestart(runDir, '_afterControlTick').status).toBe(73)
    await finishReadiness(runDir, second, 'passed')
    await appendControllerEvent(runDir, { type: 'prerequisite_ready', successful: true,
      prerequisite_id: 'P1', scope, reset_epoch: 'epoch-1', policy_fingerprint: digest })
    const restarted = advanceRestart(runDir)
    expect(restarted.status, restarted.stderr).toBe(0)
    expect(restarted.result.work_ready).toEqual([])
    await expect(assertUnitAdmission(runDir, 'A')).resolves.toBeUndefined()
    expect(restarted.result.decisions).toContainEqual(expect.objectContaining({
      unit_id: 'D', decision: 'continue' }))
  })

  it.each(['scope', 'epoch', 'policy'])(
    'retains P1 diagnosis when P1 restoration has a different %s', async (coordinate) => {
      const { runDir, second, digest } = await readinessDiagnosisFixture()
      expect(advanceRestart(runDir, '_afterControlTick').status).toBe(73)
      const original = (await ticks(runDir)).at(-1).auxiliary_requests[0]
      await finishReadiness(runDir, second, 'passed')
      await appendControllerEvent(runDir, { type: 'prerequisite_ready', successful: true,
        prerequisite_id: 'P1', scope, reset_epoch: 'epoch-1', policy_fingerprint: digest,
        ...(coordinate === 'scope' ? { scope: { ...scope, fixture_id: 'G' } }
          : coordinate === 'epoch' ? { reset_epoch: 'epoch-2' } : { policy_fingerprint: 'stale' }) })
      const restarted = advanceRestart(runDir)
      expect(restarted.status, restarted.stderr).toBe(0)
      expect(restarted.result.auxiliary_requests).toEqual([original])
      expect(restarted.result.work_ready).toHaveLength(1)
      await expect(assertUnitAdmission(runDir, 'A')).rejects.toThrow('PREREQUISITE_HELD')
    })

  it.each(['missing', 'wrong'])('fails closed for %s persisted prerequisite attribution', async (attribution) => {
    const { runDir, second } = await readinessDiagnosisFixture()
    expect(advanceRestart(runDir, '_afterControlTick').status).toBe(73)
    await finishReadiness(runDir, second, 'passed')
    const path = join(runDir, 'control', 'ticks.jsonl')
    const rows = (await readFile(path, 'utf8')).trim().split('\n').map(JSON.parse)
    const updated = rows.map((tick) => ({ ...tick, auxiliary_requests: tick.auxiliary_requests
      .map((request) => {
        if (request.reason !== 'readiness_failed') return request
        const { prerequisite_id, ...rest } = request
        return attribution === 'missing' ? rest : { ...rest, prerequisite_id: 'P2' }
      }) }))
    await writeFile(path, updated.map((tick) => JSON.stringify(tick)).join('\n') + '\n')
    const restarted = advanceRestart(runDir)
    expect(restarted.status, restarted.stderr).toBe(0)
    expect(restarted.result.work_ready).toEqual([])
    await expect(assertUnitAdmission(runDir, 'A')).rejects.toThrow('PREREQUISITE_HELD')
  })
})
