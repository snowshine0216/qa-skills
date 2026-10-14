import { readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { parseArgs } from '../../lib/pipeline/cliArgs.mjs'
import { dispatchDirectVerb } from '../../lib/pipeline/directVerbs.mjs'
import { assignExplorationLease, assertExplorationLeaseAuthority, assertExplorationLeaseBooking, readExplorationLeaseAssignment } from '../../lib/exploration/leaseAuthority.mjs'
import { readStageDispatches, recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { fixture, mark, publishedBookingFixture, writeJson } from './fixtures/parentLeaseFixture.mjs'
import { realV3Dispatch } from './fixtures/publicationLaneFixture.mjs'
describe('operator exploration lease authority', () => {
  it('assigns one immutable attested lease through the public verb and reuses an exact retry', async () => {
    const files = await fixture(), opts = parseArgs(['assign-exploration-lease', files.runDir, '--lease-file', files.leaseFile])
    expect(opts.leaseFile).toBe(files.leaseFile)
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(dispatchDirectVerb(opts)).resolves.toBe(true)
      const first = JSON.parse(output.mock.calls.at(-1)[0])
      expect(first).toMatchObject({ status: 'assigned', lease_id: expect.stringMatching(/^lease-[a-f0-9]{64}$/), receipt_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
      const path = join(files.runDir, 'exploration', 'lease_assignments', `${first.lease_id}.json`)
      const assignment = JSON.parse(await readFile(path, 'utf8'))
      expect(Object.keys(assignment).sort()).toEqual(['account', 'evidence', 'fixture_id', 'lease_id', 'lease_requirements', 'parent_planned_ids', 'policy_digest', 'prerequisite_ids', 'receipt_digest', 'reset_epoch', 'run_id', 'schema_version', 'scope'])
      expect(assignment).toMatchObject({ schema_version: 'qbt-exploration-lease-assignment/v1', run_id: files.request.run_id,
        policy_digest: files.request.policy_digest, parent_planned_ids: ['planned-A'], prerequisite_ids: ['fixture-7'],
        fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3, lease_requirements: { account: 'mstr1' }, evidence: files.request.evidence })
      const { receipt_digest: ignored, ...body } = assignment; expect(assignment.receipt_digest).toBe(sha256Bytes(canonicalLeanJson(body)))
      await expect(dispatchDirectVerb(opts)).resolves.toBe(true)
      expect(JSON.parse(output.mock.calls.at(-1)[0])).toMatchObject({ status: 'already_assigned',
        lease_id: first.lease_id, receipt_digest: first.receipt_digest })
      expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(assignment)
    } finally { output.mockRestore() }
  })
  it('rejects a digest-consistent receipt whose request lists are no longer canonical', async () => {
    const files = await fixture({ dualPrerequisite: true })
    await expect(readExplorationLeaseAssignment(files.runDir, 'f'.repeat(64))).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_ASSIGNMENT_UNAVAILABLE' })
    const assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    const path = assigned.assignment_path
    const forgedBody = { ...assigned.assignment, prerequisite_ids: ['fixture-8', 'fixture-7'], receipt_digest: undefined }
    delete forgedBody.receipt_digest
    const forged = { ...forgedBody, receipt_digest: sha256Bytes(canonicalLeanJson(forgedBody)) }
    await writeJson(path, forged)
    await expect(readExplorationLeaseAssignment(files.runDir, forged.receipt_digest)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_ASSIGNMENT_INVALID' })
  })
  it('rejects self-hashed changed requirements and a renamed or symlinked assignment file', async () => {
    const files = await fixture(), assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    const changedBody = { ...assigned.assignment, lease_requirements: { account: 'mstr1', lane: 'forged' } }; delete changedBody.receipt_digest
    const changed = { ...changedBody, receipt_digest: sha256Bytes(canonicalLeanJson(changedBody)) }
    await writeJson(assigned.assignment_path, changed); await expect(assertExplorationLeaseAuthority({ runDir: files.runDir,
      receiptDigest: changed.receipt_digest })).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_AUTHORITY_INVALID' })
    const renamed = join(files.runDir, 'exploration', 'lease_assignments', 'renamed.json')
    await rename(assigned.assignment_path, renamed); await expect(readExplorationLeaseAssignment(files.runDir,
      changed.receipt_digest)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_ASSIGNMENT_INVALID' })
    const backup = join(files.runDir, 'assignment-backup.json'); await rename(renamed, backup)
    await symlink(backup, assigned.assignment_path); await expect(readExplorationLeaseAssignment(files.runDir,
      changed.receipt_digest)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_ASSIGNMENT_INVALID' })
  })
  it('rejects conflicting orphan bytes instead of overwriting them on retry', async () => {
    const files = await fixture(), assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    await writeJson(assigned.assignment_path, { ...assigned.assignment, account: 'other-account' })
    await expect(assignExplorationLease({ runDir: files.runDir, request: files.request })).rejects
      .toMatchObject({ code: 'EXPLORATION_LEASE_ASSIGNMENT_CONFLICT' })
    expect(JSON.parse(await readFile(assigned.assignment_path, 'utf8')).account).toBe('other-account')
  })
  it('requires the operator fixture id to equal a present bound prerequisite fixture', async () => {
    const wrong = await fixture(), absent = await fixture({ boundFixture: false })
    for (const [files, request] of [[wrong, { ...wrong.request, fixture_id: 'operator-invented-fixture' }],
      [absent, absent.request]]) await expect(assignExplorationLease({ runDir: files.runDir, request }))
      .rejects.toMatchObject({ code: 'EXPLORATION_LEASE_AUTHORITY_INVALID' })
  })
  it('rejects an assigned lease after its operator evidence bytes drift', async () => {
    const files = await fixture(), assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    await writeFile(join(files.runDir, files.request.evidence.ref), '{"changed":true}\n')
    await expect(assertExplorationLeaseAuthority({ runDir: files.runDir, receiptDigest: assigned.receipt_digest,
      parentPlannedIds: files.request.parent_planned_ids })).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_EVIDENCE_INVALID' })
  })
  it('binds booking to the assigned account, fixture, reset epoch, and lease id', async () => {
    const files = await fixture(), assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    const fixtureLease = { lease_id: assigned.lease_id, fixture_id: files.request.fixture_id, account: files.request.account, reset_epoch: files.request.reset_epoch }
    const input = { runDir: files.runDir, receiptDigest: assigned.receipt_digest,
      parentPlannedIds: files.request.parent_planned_ids, fixtureLease, leaseBinding: { account: files.request.account, session: 'session-1' } }
    const booked = await assertExplorationLeaseBooking(input)
    expect(booked.leaseBinding).toMatchObject({ ...fixtureLease, lease_assignment_digest: assigned.receipt_digest, session: 'session-1' })
    for (const [field, value] of [['lease_id', 'lease-forged'], ['fixture_id', 'other-fixture'], ['reset_epoch', 4],
      ['account', 'other-account']]) await expect(assertExplorationLeaseBooking({ ...input,
      fixtureLease: { ...fixtureLease, [field]: value } })).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_AUTHORITY_INVALID' })
    await expect(assertExplorationLeaseBooking({ ...input, leaseBinding: { ...input.leaseBinding, account: 'other-account' } })).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BOOKING_INVALID' })
    for (const [field, value] of [['lease_id', 'forged'], ['fixture_id', 'forged'], ['reset_epoch', 99]]) await expect(
      assertExplorationLeaseBooking({ ...input, leaseBinding: { ...input.leaseBinding, [field]: value } }))
      .rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BOOKING_INVALID' })
  })
  it('reuses the exact orphan assignment after a crash at the receipt boundary', async () => {
    const files = await fixture(), crash = new Error('TEST_AFTER_LEASE_ASSIGNMENT')
    await expect(assignExplorationLease({ runDir: files.runDir, request: files.request, _afterAssignment: () => { throw crash } })).rejects.toBe(crash)
    const replay = await assignExplorationLease({ runDir: files.runDir, request: files.request })
    expect(replay).toMatchObject({ status: 'already_assigned', receipt_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
  })
  it('freezes the assigned logical lease into the public exploration booking', async () => {
    const files = await publishedBookingFixture(); await mark(files)
    const [dispatch] = await readStageDispatches(files.runDir, 'execution')
    expect(dispatch.lease_binding).toMatchObject({ ...files.fixtureLease, lease_assignment_digest: files.assigned.receipt_digest, account: 'mstr1', session: 'session-1', session_owner_dir: files.owner })
  })
  it('holds public booking for an active account-only actor on the same or ambiguous lease', async () => {
    for (const unitId of ['planned-A', 'unknown-planned']) {
      const files = await publishedBookingFixture(); await recordStageDispatches(files.runDir, [{ stage: 'execution', unit_kind: 'scenario', unit_id: unitId, generation: 1, lease_binding: { account: 'mstr1' } }])
      await expect(mark(files)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    }
  })
  it('uses the authenticated account from a real v3 dispatch at booking', async () => {
    const occupied = await publishedBookingFixture({ unboundCompeting: true })
    await recordStageDispatches(occupied.runDir, [realV3Dispatch()])
    await expect(mark(occupied)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    const available = await publishedBookingFixture({ unboundCompeting: true })
    await recordStageDispatches(available.runDir, [realV3Dispatch('mstr2')])
    await expect(mark(available)).resolves.toMatchObject({ status: 'dispatched' })
  })
  it('holds public booking for v3 actors and foreign or conflicting terminal evidence', async () => {
    const cases = [
      { stage: 'execution_v3' },
      { stage: 'execution', event: { kind: 'object_end', stage: 'object_creation',
        attempt: 1, id: 'planned-A', object_name: 'planned-A', unit_kind: 'object' } },
      { stage: 'execution', event: { kind: 'scenario_end', stage: 'execution',
        attempt: 1, id: 'other-scenario', scenario_id: 'planned-A' } },
      { stage: 'execution', unit_kind: 'auxiliary', unit_id: 'previous-aux',
        event: { kind: 'object_end', stage: 'execution', attempt: 1,
          id: 'previous-aux', object_name: 'other-aux', unit_kind: 'auxiliary' } },
    ]
    for (const testCase of cases) {
      const files = await publishedBookingFixture()
      if (testCase.unit_kind === 'auxiliary') await writeJson(join(files.runDir,
        'auxiliary', testCase.unit_id, 'manifest.json'), { subtype: 'setup' })
      await recordStageDispatches(files.runDir, [{ stage: testCase.stage,
        unit_kind: testCase.unit_kind ?? 'scenario',
        unit_id: testCase.unit_id ?? 'planned-A', generation: 1,
        lease_binding: { account: 'mstr1' } }])
      if (testCase.event) await appendEvent(files.runDir, testCase.event)
      await expect(mark(files)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BUSY' })
    }
  })
  it('releases public booking for exact v3 scenario and auxiliary terminals', async () => {
    const cases = [
      { stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'planned-A',
        event: { kind: 'scenario_end', stage: 'execution', attempt: 1,
          id: 'planned-A', scenario_id: 'planned-A' } },
      { stage: 'execution', unit_kind: 'auxiliary', unit_id: 'previous-aux',
        event: { kind: 'object_end', stage: 'execution', attempt: 1,
          id: 'previous-aux', object_name: 'previous-aux', unit_kind: 'auxiliary' } },
    ]
    for (const testCase of cases) {
      const files = await publishedBookingFixture()
      if (testCase.unit_kind === 'auxiliary') await writeJson(join(files.runDir,
        'auxiliary', testCase.unit_id, 'manifest.json'), { subtype: 'setup' })
      await recordStageDispatches(files.runDir, [{ stage: testCase.stage,
        unit_kind: testCase.unit_kind, unit_id: testCase.unit_id, generation: 1,
        lease_binding: { account: 'mstr1' } }])
      await appendEvent(files.runDir, testCase.event)
      await expect(mark(files)).resolves.toMatchObject({ status: 'dispatched' })
    }
  })
  it('rejects changed or deleted sources and missing or forged parent authority before booking', async () => {
    const cases = [
      async (files) => writeFile(join(files.runDir, files.source.ref), 'changed\n'), async (files) => rm(join(files.runDir, files.oracleSource.ref)),
      async (files) => rm(join(files.runDir, 'exploration', 'parent_decisions', 'receipts', `${files.submitted.decision_id}.json`)),
      async (files) => {
        const path = join(files.runDir, 'exploration', 'parent_decisions', `000000000001-${files.submitted.decision_id}.json`); await writeJson(path, { ...JSON.parse(await readFile(path)), rationale: 'forged lineage' })
      },
    ]
    for (const mutate of cases) {
      const files = await publishedBookingFixture(); await mutate(files)
      await expect(mark(files)).rejects.toMatchObject({ code: expect.stringMatching(/^EXPLORATION_PARENT_DECISION_/) })
      expect(await readStageDispatches(files.runDir, 'execution')).toEqual([])
    }
  })
  it('rejects a changed malformed deadline before the public booking is recorded', async () => {
    const files = await publishedBookingFixture(); await writeJson(join(files.runDir, 'run.json'), { run_id: files.policy.run_id, pw_session_name: 'session-1', budget_deadline: 'not-an-iso-timestamp' })
    await expect(mark(files)).rejects.toMatchObject({ code: 'ACTION_BUDGET_DEADLINE_INVALID' })
    expect(await readStageDispatches(files.runDir, 'execution')).toEqual([])
  })
  it('rejects a v2 new booking without the operator lease assignment digest', async () => {
    const files = await publishedBookingFixture({ includeLeaseDigest: false }); await expect(mark(files)).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_BOOKING_INVALID' }); expect(await readStageDispatches(files.runDir, 'execution')).toEqual([])
  })
  it('keeps exact pointed legacy-v1 booking compatibility without a new lease digest', async () => {
    const files = await publishedBookingFixture({ includeLeaseDigest: false, legacyBudget: true }); await expect(mark(files)).resolves.toMatchObject({ status: 'dispatched' })
  })
})
