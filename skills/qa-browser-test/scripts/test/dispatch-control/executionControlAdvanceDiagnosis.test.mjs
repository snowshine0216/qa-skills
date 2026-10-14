import { readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { advanceExecutionControl } from '../../lib/dispatch-control/executionControlAdvance.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { dispatchLedgerEvidence } from '../../lib/dispatch-control/dispatchRequestIdentity.mjs'
import { recordStageDispatches, readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { blockerId } from '../../lib/execution-control/scopedAdmission.mjs'
import { appendEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { terminal } from '../execution-control/auxiliaryAuthorityFixtures.mjs'
import { auxiliaryIdentity } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { diagnosisFixture, advanceInNewProcess, commitFixturePolicy, scope, attemptPath, observedAt, json, read, ticks } from './diagnosisRestartFixtures.mjs'

describe('diagnosis work-ready restart', () => {
  it.each(['_afterControlTick', '_afterAuxiliaryPrepared'])(
    'replays the exact persisted diagnosis after %s interruption', async (hook) => {
      const { runDir } = await diagnosisFixture()
      const crash = new Error(`TEST_${hook}`)
      await expect(advanceExecutionControl({ runDir, observedAt,
        [hook]: () => { throw crash } })).rejects.toBe(crash)
      const original = (await ticks(runDir))[0].auxiliary_requests[0]
      expect(original).toMatchObject({ subtype: 'diagnosis', reason: 'uncertain_blocker' })
      const reservedPath = attemptPath(runDir, { aux_id: auxiliaryIdentity(original), generation: 1 })
      const reservedBefore = await readFile(reservedPath, 'utf8').catch(() => null)

      const replay = await advanceExecutionControl({ runDir, observedAt })

      expect(replay.auxiliary_requests).toEqual([original])
      expect(replay.work_ready).toEqual([expect.objectContaining({ request_id: original.request_id,
        aux_id: auxiliaryIdentity(original), proposal_digest: original.proposal_digest,
        generation: 1, dispatch_request: expect.any(Object) })])
      expect(await read(join(runDir, 'auxiliary', replay.work_ready[0].aux_id, 'manifest.json')))
        .toMatchObject({ body: original.body, proposal_digest: original.proposal_digest })
      if (reservedBefore) expect(await readFile(reservedPath, 'utf8')).toBe(reservedBefore)
      expect(replay.decisions).toContainEqual(expect.objectContaining({
        unit_id: 'D', decision: 'continue', reason: 'admission_clear' }))
    })
})

describe('diagnosis delivery authority', () => {
  it('keeps one fresh handoff and reservation until booking, then never duplicates booking', async () => {
    const { runDir } = await diagnosisFixture()
    const first = await advanceExecutionControl({ runDir, observedAt })
    expect(first.work_ready).toHaveLength(1)
    const work = first.work_ready[0]
    const before = await readFile(attemptPath(runDir, work), 'utf8')
    const second = await advanceExecutionControl({ runDir, observedAt })
    expect(second.work_ready[0]).toMatchObject({ aux_id: work.aux_id,
      generation: 1, request_id: work.request_id, dispatch_request: work.dispatch_request })
    expect(await readFile(attemptPath(runDir, work), 'utf8')).toBe(before)
    await markAuxiliaryDispatchedCli({ runDir, auxId: work.aux_id, attempt: 1,
      subagent: 'qa-scenario-executor', manifestPath: work.manifest_path })
    for (let poll = 0; poll < 2; poll += 1) {
      expect((await advanceExecutionControl({ runDir, observedAt: new Date().toISOString() }))
        .work_ready).toEqual([])
    }
    expect((await readStageDispatches(runDir, 'execution')).filter((row) =>
      row.unit_kind === 'auxiliary' && row.unit_id === work.aux_id)).toHaveLength(1)
    expect((await readEvents(runDir)).filter((event) => event.kind === 'object_start'
      && event.object_name === work.aux_id)).toHaveLength(1)
    expect((await read(attemptPath(runDir, work))).deadline).toBe(JSON.parse(before).deadline)
  })

  it('never re-emits after an exact terminal actor receipt even if its diagnosis effect is lost', async () => {
    const { runDir } = await diagnosisFixture()
    const work = (await advanceExecutionControl({ runDir, observedAt })).work_ready[0]
    await terminal(runDir, work, 1, { run_id: 'diagnosis-restart' })
    const path = join(runDir, 'control', 'events.jsonl')
    const raw = await readFile(path, 'utf8')
    await writeFile(path, raw.split('\n').filter((line) => line
      && JSON.parse(line).type !== 'diagnosis_observed').join('\n') + '\n')
    expect((await advanceExecutionControl({ runDir, observedAt })).work_ready).toEqual([])
    expect(await read(join(runDir, 'auxiliary', work.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json'))).toMatchObject({ aux_id: work.aux_id, generation: 1 })
  })
})


describe('current diagnosis intent', () => {
  it('drops a persisted intent when its exact blocker is resolved', async () => {
    const { runDir } = await diagnosisFixture()
    await advanceExecutionControl({ runDir, observedAt })
    await appendControllerEvent(runDir, { type: 'blocker_resolved', successful: true,
      blocker_id: blockerId({ runId: 'diagnosis-restart', scope,
        prerequisiteId: 'fixture-F', resetEpoch: 'epoch-1' }),
      scope, reset_epoch: 'epoch-1' })
    const result = await advanceExecutionControl({ runDir, observedAt })
    expect(result.work_ready).toEqual([])
    expect(result.decisions).toContainEqual(expect.objectContaining({
      unit_id: 'D', decision: 'continue' }))
  })

  it.each(['scope', 'epoch'])('drops a never-materialized intent after a current %s change',
    async (change) => {
      const { runDir, requirement } = await diagnosisFixture()
      await expect(advanceExecutionControl({ runDir, observedAt,
        _afterControlTick: () => { throw new Error('AFTER_TICK') } })).rejects.toThrow('AFTER_TICK')
      for (const id of ['A', 'D']) await appendEvent(runDir, {
        kind: 'scenario_end', stage: 'execution', id, scenario_id: id, attempt: 1 })
      await rm(join(runDir, 'scenarios', 'A', 'attempts', '1', 'checkpoints'), { recursive: true })
      await commitFixturePolicy(runDir, { ...requirement,
        ...(change === 'scope' ? { scope: { ...scope, environment_build: 'env@2' } }
          : { reset_epoch: 'epoch-2' }) })
      const result = await advanceExecutionControl({ runDir, observedAt })
      expect(result.auxiliary_requests).toEqual([])
      expect(result.work_ready).toEqual([])
    })
})


it.each(['_afterControlTick', '_afterAuxiliaryPrepared'])(
  'recovers the original diagnosis after process death at %s', async (hook) => {
    const { runDir } = await diagnosisFixture()
    expect(advanceInNewProcess(runDir, hook).status).toBe(73)
    const original = (await ticks(runDir))[0].auxiliary_requests[0]
    const restarted = advanceInNewProcess(runDir)
    expect(restarted.stderr).toBe('')
    expect(restarted.status).toBe(0)
    expect(restarted.result.auxiliary_requests).toEqual([original])
    const work = restarted.result.work_ready[0]
    expect(work).toMatchObject({ aux_id: auxiliaryIdentity(original), generation: 1,
      request_id: original.request_id, proposal_digest: original.proposal_digest })
    const before = await readFile(attemptPath(runDir, work), 'utf8')
    expect(advanceInNewProcess(runDir).result.work_ready[0]).toMatchObject({
      aux_id: work.aux_id, generation: 1, dispatch_request: work.dispatch_request })
    expect(await readFile(attemptPath(runDir, work), 'utf8')).toBe(before)
  })

it('drops failed-readiness diagnosis when current readiness has been restored', async () => {
  const { runDir, digest } = await diagnosisFixture()
  await appendControllerEvent(runDir, { type: 'prerequisite_readiness_failed',
    prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
    policy_fingerprint: digest })
  await expect(advanceExecutionControl({ runDir, observedAt,
    _afterControlTick: () => { throw new Error('AFTER_TICK') } })).rejects.toThrow('AFTER_TICK')
  await appendControllerEvent(runDir, { type: 'blocker_resolved', successful: true,
    blocker_id: blockerId({ runId: 'diagnosis-restart', scope,
      prerequisiteId: 'fixture-F', resetEpoch: 'epoch-1' }), scope, reset_epoch: 'epoch-1' })
  await appendControllerEvent(runDir, { type: 'prerequisite_ready', successful: true,
    prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1', policy_fingerprint: digest })
  const result = await advanceExecutionControl({ runDir, observedAt })
  expect(result.work_ready).toEqual([])
  expect(result.decisions).toContainEqual(expect.objectContaining({
    unit_id: 'D', decision: 'continue' }))
})

it('retains the earlier overall deadline and allowance through replay under an existing advance claim', async () => {
  const { runDir } = await diagnosisFixture()
  const deadline = new Date(Date.now() + 120_000).toISOString()
  await json(join(runDir, 'run.json'), { run_id: 'diagnosis-restart', deadline })
  const first = await advanceExecutionControl({ runDir, observedAt })
  const work = first.work_ready[0]
  const reservation = await readFile(attemptPath(runDir, work), 'utf8')
  expect(JSON.parse(reservation)).toMatchObject({ deadline,
    budget_provenance: { reserved_active_seconds: 300,
      overall_run_budget: { source: 'run.json.deadline', deadline } } })
  const replay = await withDispatchAdvanceLock(runDir, (dispatchAdvanceClaim) =>
    advanceExecutionControl({ runDir, observedAt, dispatchAdvanceClaim }))
  expect(replay.work_ready[0]).toMatchObject({ aux_id: work.aux_id, generation: 1 })
  expect(await readFile(attemptPath(runDir, work), 'utf8')).toBe(reservation)
})

it.each(['booking', 'running'])('suppresses replay from authoritative %s history alone', async (history) => {
  const { runDir } = await diagnosisFixture()
  const work = (await advanceExecutionControl({ runDir, observedAt })).work_ready[0]
  if (history === 'booking') {
    await recordStageDispatches(runDir, [{ stage: 'execution', unit_kind: 'auxiliary',
      unit_id: work.aux_id, generation: 1, manifest_path: work.manifest_path,
      output_path: work.output_path, ...dispatchLedgerEvidence(runDir, work.dispatch_request) }])
    expect((await readEvents(runDir)).filter((event) => event.object_name === work.aux_id)).toEqual([])
  } else {
    await markAuxiliaryDispatchedCli({ runDir, auxId: work.aux_id, attempt: 1,
      subagent: 'qa-scenario-executor', manifestPath: work.manifest_path })
    await json(join(runDir, 'dispatch', 'stage_pool_requests.json'), [])
  }
  expect((await advanceExecutionControl({ runDir, observedAt: new Date().toISOString() }))
    .work_ready).toEqual([])
})
