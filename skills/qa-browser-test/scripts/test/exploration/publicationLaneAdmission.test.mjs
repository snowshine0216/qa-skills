import { existsSync } from 'node:fs'
import { readFile, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { readCommittedExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
import { publishExplorationCharter } from '../../lib/exploration/charterPublication.mjs'
import { assertPublicationAdmission, resolvePublicationLeaseAuthority } from '../../lib/exploration/publicationAdmission.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'
import { blockerEvent, preparedBooking, proposalVariant,
  publicationLaneFixture as fixture, realV3Dispatch, setV1CompetingStatus,
  writeJson } from './fixtures/publicationLaneFixture.mjs'
const blockerDrain = (files) => async (runDir, { commitClaim }) => {
  expect(existsSync(join(runDir, '.dispatch-advance.lock'))).toBe(true)
  expect(existsSync(join(runDir, '.commit.lock'))).toBe(true)
  await appendControllerEvent(runDir, blockerEvent(files), { commitClaim })
  return { active_blockers: [] }
}
describe('exploration publication lane admission', () => {
  it('drains checkpoints under both locks before deciding whether required P1 is runnable', async () => {
    for (const version of [1, 2, 3]) {
      const files = await fixture('P1', version)
      await expect(publishExplorationCharter({ ...files.input,
        _drainCheckpoints: blockerDrain(files) }))
        .resolves.toMatchObject({ status: 'published' })
      const runnable = await fixture('P1', version)
      await expect(publishExplorationCharter(runnable.input))
        .rejects.toMatchObject({ code: 'EXPLORATION_REQUIRED_PRIORITY' })
    }
  })
  it('uses canonical v2 source-scenario priority at booking for runnable and held P1 work', async () => {
    const v1PendingFiles = await fixture('P1', 1, 'pass')
    const v1Pending = await preparedBooking(v1PendingFiles)
    await setV1CompetingStatus(v1PendingFiles.runDir, 'pending')
    await expect(v1Pending.mark()).rejects.toMatchObject({ code: 'EXPLORATION_REQUIRED_PRIORITY' })
    const v1HeldFiles = await fixture('P1', 1, 'pass'), v1Held = await preparedBooking(v1HeldFiles)
    await setV1CompetingStatus(v1HeldFiles.runDir, 'pending')
    await appendControllerEvent(v1HeldFiles.runDir, blockerEvent(v1HeldFiles))
    await expect(v1Held.mark()).resolves.toMatchObject({ status: 'dispatched' })
    const v1P2 = await preparedBooking(await fixture('P2', 1))
    await expect(v1P2.mark()).resolves.toMatchObject({ status: 'dispatched' })
    const p1 = await fixture('P1', 2, 'pass'), pending = await preparedBooking(p1)
    await writeJson(join(p1.runDir, 'scenarios', 'planned-B', 'check_journal.json'),
      [{ check_id: 'check-planned-B', status: 'pending' }])
    await expect(pending.mark()).rejects.toMatchObject({ code: 'EXPLORATION_REQUIRED_PRIORITY' })
    const heldFiles = await fixture('P1', 2, 'pass'), held = await preparedBooking(heldFiles)
    await writeJson(join(heldFiles.runDir, 'scenarios', 'planned-B', 'check_journal.json'),
      [{ check_id: 'check-planned-B', status: 'pending' }])
    await appendControllerEvent(heldFiles.runDir, blockerEvent(heldFiles))
    await expect(held.mark()).resolves.toMatchObject({ status: 'dispatched' })
    const p2 = await preparedBooking(await fixture('P2', 2))
    await expect(p2.mark()).resolves.toMatchObject({ status: 'dispatched' })
  })
  it('holds a distinct decision while another pointer owns the lane', async () => {
    const files = await fixture()
    await publishExplorationCharter(files.input)
    await expect(publishExplorationCharter(proposalVariant(files.input, 'second-decision')))
      .rejects.toMatchObject({ code: 'EXPLORATION_LANE_BUSY' })
  })
  it('admits a distinct charter after exact terminal settlement releases the lane', async () => {
    const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
    await commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.resultFile, publishDisposition: prepared.publishDisposition })
    const frozenPath = join(prepared.files.runDir, 'exploration', 'charters',
      `${prepared.files.published.aux_id}.json`)
    const frozen = JSON.parse(await readFile(frozenPath, 'utf8'))
    const { charter_id: _id, proposal_digest: _proposal, source_fingerprint: _source,
      generation: _generation, ...proposal } = frozen
    const input = { runDir: prepared.files.runDir,
      charter: { ...proposal, hypothesis: { ...proposal.hypothesis,
        statement: `${proposal.hypothesis.statement} after terminal settlement` } },
      parentPlannedIds: ['planned-A'],
      leaseAssignmentDigest: prepared.files.auxiliary.body.lease_assignment_digest }
    const committed = await readCommittedExecutionPolicy(prepared.files.runDir)
    const leaseAuthority = await resolvePublicationLeaseAuthority(input)
    await expect(assertPublicationAdmission({ runDir: prepared.files.runDir, committed,
      parentPlannedIds: ['planned-A'], auxId: 'aux-next-charter', generation: 1,
      existingPointer: null, leaseAuthority })).resolves.toMatchObject({ mode: 'new' })
  })
  it('holds publication while an account-only planned actor may occupy the logical lease', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'dispatch', 'stage_pool_requests.json'), [{
      stage: 'execution', unit_kind: 'scenario', unit_id: 'planned-A', generation: 1,
      lease_binding: { account: 'mstr1' },
    }])
    await expect(publishExplorationCharter(files.input))
      .rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    expect(await readdir(join(files.runDir, 'exploration', 'charters'))
      .catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))).toEqual([])
  })
  it('uses the authenticated account from a real v3 dispatch without fixture requirements', async () => {
    const occupied = await fixture('P2', 3, 'pending', { unboundCompeting: true })
    await recordStageDispatches(occupied.runDir, [realV3Dispatch()])
    await expect(publishExplorationCharter(occupied.input))
      .rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    const available = await fixture('P2', 3, 'pending', { unboundCompeting: true })
    await recordStageDispatches(available.runDir, [realV3Dispatch('mstr2')])
    await expect(publishExplorationCharter(available.input))
      .resolves.toMatchObject({ status: 'published' })
  })
  it('holds publication for v3 actors and foreign or conflicting terminal evidence', async () => {
    const cases = [
      { stage: 'execution_v3' },
      { stage: 'execution', event: { kind: 'object_end', stage: 'object_creation',
        attempt: 1, id: 'planned-A', object_name: 'planned-A', unit_kind: 'object' } },
      { stage: 'execution', event: { kind: 'scenario_end', stage: 'execution',
        attempt: 1, id: 'other-scenario', scenario_id: 'planned-A' } },
      { stage: 'execution', event: { kind: 'scenario_end', stage: 'object_creation',
        attempt: 1, id: 'planned-A', scenario_id: 'planned-A' } },
      { stage: 'execution', event: { kind: 'scenario_end', stage: 'execution',
        attempt: 2, id: 'planned-A', scenario_id: 'planned-A' } },
      { stage: 'execution', unit_kind: 'auxiliary', unit_id: 'previous-aux',
        event: { kind: 'object_end', stage: 'execution', attempt: 1,
          id: 'previous-aux', object_name: 'other-aux', unit_kind: 'auxiliary' } },
    ]
    for (const testCase of cases) {
      const files = await fixture()
      if (testCase.unit_kind === 'auxiliary') await writeJson(join(files.runDir,
        'auxiliary', testCase.unit_id, 'manifest.json'), { subtype: 'setup' })
      await recordStageDispatches(files.runDir, [{ stage: testCase.stage,
        unit_kind: testCase.unit_kind ?? 'scenario',
        unit_id: testCase.unit_id ?? 'planned-A', generation: 1,
        lease_binding: { account: 'mstr1' } }])
      if (testCase.event) await appendEvent(files.runDir, testCase.event)
      await expect(publishExplorationCharter(files.input))
        .rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    }
  })
  it('releases publication for exact v3, classic, and auxiliary terminal evidence', async () => {
    const cases = [
      { stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'planned-A',
        event: { kind: 'scenario_end', stage: 'execution', attempt: 1,
          id: 'planned-A', scenario_id: 'planned-A' } },
      { stage: 'execution', unit_kind: 'scenario', unit_id: 'planned-A',
        event: { kind: 'scenario_end', stage: 'execution', attempt: 1,
          id: 'planned-A', scenario_id: 'planned-A' } },
      { stage: 'execution', unit_kind: 'auxiliary', unit_id: 'previous-aux',
        event: { kind: 'object_end', stage: 'execution', attempt: 1,
          id: 'previous-aux', object_name: 'previous-aux', unit_kind: 'auxiliary' } },
    ]
    for (const testCase of cases) {
      const files = await fixture()
      if (testCase.unit_kind === 'auxiliary') await writeJson(join(files.runDir,
        'auxiliary', testCase.unit_id, 'manifest.json'), { subtype: 'setup' })
      await recordStageDispatches(files.runDir, [{ stage: testCase.stage,
        unit_kind: testCase.unit_kind, unit_id: testCase.unit_id, generation: 1,
        lease_binding: { account: 'mstr1' } }])
      await appendEvent(files.runDir, testCase.event)
      await expect(publishExplorationCharter(files.input))
        .resolves.toMatchObject({ status: 'published' })
    }
  })
  it('recovers the same prepointer reservation only with exact no-actor proof', async () => {
    const files = await fixture()
    const crash = new Error('TEST_AFTER_RESERVATION')
    await expect(publishExplorationCharter({ ...files.input,
      _afterReservation: () => { throw crash } })).rejects.toBe(crash)
    await expect(publishExplorationCharter(proposalVariant(files.input, 'other-reservation')))
      .rejects.toMatchObject({ code: 'EXPLORATION_LANE_BUSY' })
    await expect(publishExplorationCharter(files.input))
      .resolves.toMatchObject({ status: 'published' })
    const unsafe = await fixture()
    await expect(publishExplorationCharter({ ...unsafe.input,
      _afterReservation: () => { throw crash } })).rejects.toBe(crash)
    const [name] = await readdir(join(unsafe.runDir, 'exploration', 'charters'))
    const auxId = name.replace(/\.json$/, '')
    await writeJson(join(unsafe.runDir, 'auxiliary', auxId, 'attempts', '1', 'attempt.json'), {
      schema_version: 'qbt-auxiliary-attempt/v1', aux_id: auxId, generation: 1,
      status: 'dispatched', actor: { subagent: 'qa-scenario-executor' } })
    await expect(publishExplorationCharter(unsafe.input))
      .rejects.toMatchObject({ code: 'EXPLORATION_LANE_REPLAY_UNSAFE' })
  })
  it('preserves the lease receipt and repairs the same pointer while draining', async () => {
    const files = await fixture()
    const published = await publishExplorationCharter(files.input)
    const manifestPath = join(files.runDir, 'auxiliary', published.aux_id, 'manifest.json')
    expect(JSON.parse(await readFile(manifestPath, 'utf8')).body.lease_assignment_digest)
      .toBe(files.input.leaseAssignmentDigest)
    await unlink(join(files.runDir, 'control', 'auxiliary_manifest.jsonl'))
    await writeJson(join(files.runDir, 'dispatch', 'stage_pool_requests.json'), [{
      stage: 'execution', unit_kind: 'scenario', unit_id: 'planned-A', generation: 1,
      lease_binding: { account: 'mstr1' },
    }])
    await setExplorationAdmission(files.runDir, 'draining')
    await expect(publishExplorationCharter(files.input))
      .resolves.toMatchObject({ status: 'repaired', aux_id: published.aux_id })
  })
})
