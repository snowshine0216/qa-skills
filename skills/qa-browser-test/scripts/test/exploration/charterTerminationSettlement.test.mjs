import { readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { advanceClassicDispatchLifecycle } from '../../lib/dispatch-control/v3DispatchLifecycle.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { readActionBudget, settleActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { installTerminationEvidence } from '../dispatch-control/terminationLifecycleFixtures.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'

const shifted = (timestamp, milliseconds) => new Date(Date.parse(timestamp) + milliseconds).toISOString()

async function confirmedLateTermination({ inFlight = false, modernInFlight = false } = {}) {
  const originalTmp = process.env.TMPDIR
  process.env.TMPDIR = await realpath(tmpdir())
  const prepared = await prepareTerminalCommitFixture()
  process.env.TMPDIR = originalTmp
  const [record] = await readStageDispatches(prepared.files.runDir, 'execution')
  const start = (await readEvents(prepared.files.runDir)).find((event) => (
    event.kind === 'object_start' && event.object_name === prepared.files.published.aux_id))
  const requestedAt = shifted(start.timestamp, 46 * 60_000)
  const terminatedAt = shifted(requestedAt, 1000)
  await rm(record.output_path, { force: true })
  await installTerminationEvidence(prepared.files.runDir, record, { spawnedAt: start.timestamp,
    boundAt: shifted(start.timestamp, 1000), requestedAt, terminatedAt })
  if (inFlight) {
    const budgetPath = join(prepared.files.runDir, 'exploration', 'action-budgets',
      `${prepared.files.published.aux_id}-1.json`)
    const budget = JSON.parse(await readFile(budgetPath, 'utf8'))
    const { completed_at: _completed, elapsed_seconds: _elapsed, timed_out: _timed,
      overshoot_seconds: _overshoot, ...pending } = budget.permits[0]
    const request = JSON.parse(await readFile(record.termination_request_path, 'utf8'))
    const modernBody = { ...pending, route_claim_digest: 'a'.repeat(64),
      checkpoint_sequence: 1, checkpoint_digest: 'b'.repeat(64), receipt_event_cursor: 1,
      response_id: 'decision-1', response_sequence: 1, response_decision: 'continue',
      response_evidence_cursor: 1, ack_digest: 'c'.repeat(64), authority_digest: 'd'.repeat(64),
      invocation_outcome: null, termination_request_state: 'requested', exit_status: null,
      signal: null, error_code: null,
      termination_request_digest: sha256Bytes(canonicalLeanJson(request)) }
    const modern = { ...modernBody,
      permit_outcome_digest: sha256Bytes(canonicalLeanJson(modernBody)) }
    await writeFile(budgetPath, canonicalLeanJson({ ...budget,
      permits: [modernInFlight ? modern : pending] }))
    await unlink(join(prepared.files.runDir, prepared.result.action_receipt_refs[0]))
  }
  return { ...prepared, record, start, terminatedAt,
    observedAt: shifted(terminatedAt, 1000) }
}

async function syntheticCancellation(options) {
  const prepared = await confirmedLateTermination(options)
  const synthetic = Object.assign(new Error('synthetic ready'), { code: 'TEST_SYNTHETIC_READY' })
  await expect(advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
    observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }),
    commitAuxiliary: async () => { throw synthetic } })).rejects.toBe(synthetic)
  return prepared
}

describe('exploration termination settlement', () => {
  it('settles exact late confirmed exploration cancellation at full reserved charge once', async () => {
    const prepared = await confirmedLateTermination()
    const { files, record, observedAt, terminatedAt } = prepared
    const advance = () => advanceClassicDispatchLifecycle({ runDir: files.runDir, observedAt,
      close: async () => ({ ok: true, gone: true }) })

    await expect(advance()).resolves.toMatchObject({ retries: [],
      exhausted: [files.published.aux_id] })
    const result = JSON.parse(await readFile(record.output_path, 'utf8'))
    expect(result).toMatchObject({ outcome: 'cancelled', finished_at: terminatedAt,
      active_seconds: null, active_seconds_provenance: 'unavailable', planned_credit: false })
    const settled = await readActionBudget(files.runDir, files.published.aux_id, 1)
    expect(settled).toMatchObject({ status: 'settled', spent_seconds: 300,
      refunded_seconds: 0, spend_provenance: 'termination_full_charge' })
    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: files.published.aux_id,
      generation: 1, resultFile: record.output_path,
      sessionOwnerDir: record.session_owner_dir })).resolves.toMatchObject({ status: 'already_committed' })
    expect(await readActionBudget(files.runDir, files.published.aux_id, 1)).toEqual(settled)
    const journal = (await readFile(join(files.runDir, 'exploration', 'risk_journal.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(journal.filter((row) => row.charter_id === files.published.aux_id
      && row.disposition === 'cancelled')).toHaveLength(1)
  })

  it('marks an interrupted action permit against exact termination before settlement', async () => {
    const prepared = await confirmedLateTermination({ inFlight: true })
    await advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
      observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }) })

    const budget = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
    expect(budget.permits[0]).toMatchObject({ refused: true,
      refusal_reason: 'confirmed_termination',
      termination_receipt_sha256: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(budget).toMatchObject({ status: 'settled', spent_seconds: 300,
      refunded_seconds: 0, spend_provenance: 'termination_full_charge' })
  })

  it('settles a digest-valid modern in-flight permit after confirmed termination', async () => {
    const prepared = await confirmedLateTermination({ inFlight: true, modernInFlight: true })
    await advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
      observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }) })

    const budget = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
    expect(budget).toMatchObject({ status: 'settled', permits: [{
      invocation_outcome: 'refused', refusal_reason: 'confirmed_termination',
      termination_request_state: 'requested',
      permit_outcome_digest: expect.stringMatching(/^[a-f0-9]{64}$/),
    }] })
  })

  it.each(['passed', 'failed'])('rejects late %s despite confirmed termination', async (outcome) => {
    const prepared = await confirmedLateTermination()
    const late = { ...prepared.result, outcome, finished_at: prepared.terminatedAt }
    await writeFile(prepared.record.output_path, canonicalLeanJson(late))

    await expect(commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.record.output_path,
      sessionOwnerDir: prepared.record.session_owner_dir }))
      .rejects.toMatchObject({ code: 'AUXILIARY_BUDGET_EXCEEDED' })
    await expect(readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1))
      .resolves.toMatchObject({ status: 'reserved' })
  })

  it('rejects late cancellation after exact termination receipt is removed', async () => {
    const prepared = await confirmedLateTermination()
    const synthetic = Object.assign(new Error('synthetic ready'), { code: 'TEST_SYNTHETIC_READY' })
    await expect(advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
      observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }),
      commitAuxiliary: async () => { throw synthetic } })).rejects.toBe(synthetic)
    await unlink(prepared.record.termination_receipt_path)

    await expect(commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.record.output_path,
      sessionOwnerDir: prepared.record.session_owner_dir }))
      .rejects.toMatchObject({ code: 'EXPLORATION_TERMINATION_AUTHORITY_INVALID' })
    await expect(readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1))
      .resolves.toMatchObject({ status: 'reserved' })
  })

  it('rejects forged frozen identity before marking an interrupted permit', async () => {
    const prepared = await confirmedLateTermination({ inFlight: true })
    const synthetic = Object.assign(new Error('synthetic ready'), { code: 'TEST_SYNTHETIC_READY' })
    await expect(advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
      observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }),
      commitAuxiliary: async () => { throw synthetic } })).rejects.toBe(synthetic)
    const result = JSON.parse(await readFile(prepared.record.output_path, 'utf8'))
    await writeFile(prepared.record.output_path, canonicalLeanJson({ ...result,
      scope: { ...result.scope, account: 'foreign' } }))

    await expect(commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.record.output_path,
      sessionOwnerDir: prepared.record.session_owner_dir }))
      .rejects.toMatchObject({ code: 'EXPLORATION_TERMINATION_AUTHORITY_INVALID' })
    const budget = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
    expect(budget.permits[0]).not.toHaveProperty('completed_at')
    expect(budget.status).toBe('reserved')
  })

  it.each([
    ['measured active time', { active_seconds: 1 }],
    ['planned credit', { planned_credit: true }],
    ['passed oracle', { oracle: { source_ref: 'forged' } }],
    ['positive control', { positive_control: { passed: true, evidence_refs: [] } }],
    ['behavioral candidates', { behavioral_candidates: [] }],
    ['measured usage', { usage: { input_tokens: 1, output_tokens: 1, usd_estimate: 0 } }],
  ])('rejects cancelled result carrying %s before permit mutation', async (_label, patch) => {
    const prepared = await syntheticCancellation({ inFlight: true })
    const result = JSON.parse(await readFile(prepared.record.output_path, 'utf8'))
    await writeFile(prepared.record.output_path, canonicalLeanJson({ ...result, ...patch }))

    await expect(commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.record.output_path,
      sessionOwnerDir: prepared.record.session_owner_dir }))
      .rejects.toMatchObject({ code: 'EXPLORATION_TERMINATION_AUTHORITY_INVALID' })
    const budget = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
    expect(budget.status).toBe('reserved')
    expect(budget.permits[0]).not.toHaveProperty('completed_at')
  })

  it.each(['schema_version', 'action_receipt_refs', 'planned_credit'])(
    'rejects cancelled result missing %s before permit mutation', async (field) => {
      const prepared = await syntheticCancellation({ inFlight: true })
      const result = JSON.parse(await readFile(prepared.record.output_path, 'utf8'))
      delete result[field]
      await writeFile(prepared.record.output_path, canonicalLeanJson(result))

      await expect(commitAuxiliaryResult({ runDir: prepared.files.runDir,
        auxId: prepared.files.published.aux_id, generation: 1,
        resultFile: prepared.record.output_path,
        sessionOwnerDir: prepared.record.session_owner_dir }))
        .rejects.toMatchObject({ code: 'EXPLORATION_TERMINATION_AUTHORITY_INVALID' })
      const budget = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
      expect(budget.status).toBe('reserved')
      expect(budget.permits[0]).not.toHaveProperty('completed_at')
    },
  )

  it('rejects measured cancellation at the settlement boundary', async () => {
    const prepared = await syntheticCancellation()
    const result = { ...JSON.parse(await readFile(prepared.record.output_path, 'utf8')),
      active_seconds: 1 }
    await writeFile(join(prepared.files.runDir, 'auxiliary', prepared.files.published.aux_id,
      'result.json'), canonicalLeanJson(result))
    const receipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1',
      aux_id: result.aux_id, generation: 1, outcome: 'cancelled',
      finished_at: result.finished_at,
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
    await writeFile(join(prepared.files.runDir, 'auxiliary', result.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json'), canonicalLeanJson(receipt))

    await expect(settleActionBudget({ runDir: prepared.files.runDir,
      auxId: result.aux_id, generation: 1, terminalReceipt: receipt }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_RECEIPT_INVALID' })
    await expect(readActionBudget(prepared.files.runDir, result.aux_id, 1))
      .resolves.toMatchObject({ status: 'reserved' })
  })

  it('resumes receipt and settlement crashes without double charge or journal append', async () => {
    const prepared = await confirmedLateTermination()
    const synthetic = Object.assign(new Error('synthetic ready'), { code: 'TEST_SYNTHETIC_READY' })
    await expect(advanceClassicDispatchLifecycle({ runDir: prepared.files.runDir,
      observedAt: prepared.observedAt, close: async () => ({ ok: true, gone: true }),
      commitAuxiliary: async () => { throw synthetic } })).rejects.toBe(synthetic)
    const commit = (overrides = {}) => commitAuxiliaryResult({ runDir: prepared.files.runDir,
      auxId: prepared.files.published.aux_id, generation: 1,
      resultFile: prepared.record.output_path,
      sessionOwnerDir: prepared.record.session_owner_dir, ...overrides })
    const receiptCrash = Object.assign(new Error('after receipt'), { code: 'TEST_AFTER_RECEIPT' })
    await expect(commit({ _afterTerminalReceipt: () => { throw receiptCrash } }))
      .rejects.toBe(receiptCrash)
    await expect(readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1))
      .resolves.toMatchObject({ status: 'reserved' })
    const journalCrash = Object.assign(new Error('after settlement'), { code: 'TEST_AFTER_SETTLEMENT' })
    await expect(commit({ publishDisposition: async () => { throw journalCrash } }))
      .rejects.toBe(journalCrash)
    const settled = await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1)
    expect(settled).toMatchObject({ status: 'settled', spent_seconds: 300,
      refunded_seconds: 0, spend_provenance: 'termination_full_charge' })
    await expect(readFile(join(prepared.files.runDir, 'exploration', 'risk_journal.jsonl')))
      .rejects.toMatchObject({ code: 'ENOENT' })
    await expect(commit()).resolves.toMatchObject({ status: 'already_committed' })
    expect(await readActionBudget(prepared.files.runDir, prepared.files.published.aux_id, 1))
      .toEqual(settled)
    const journal = (await readFile(join(prepared.files.runDir,
      'exploration', 'risk_journal.jsonl'), 'utf8')).trim().split('\n')
    expect(journal).toHaveLength(1)
  })
})
