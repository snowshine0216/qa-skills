import { readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { advanceClassicDispatchLifecycle } from '../../lib/dispatch-control/v3DispatchLifecycle.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { appendEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { installTerminationEvidence } from '../dispatch-control/terminationLifecycleFixtures.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'
const shifted = (timestamp, milliseconds) => new Date(Date.parse(timestamp) + milliseconds).toISOString()
async function realTerminationFixture() {
  const originalTmp = process.env.TMPDIR; process.env.TMPDIR = await realpath(tmpdir())
  const prepared = await prepareTerminalCommitFixture(); process.env.TMPDIR = originalTmp
  const { files } = prepared
  const [record] = await readStageDispatches(files.runDir, 'execution')
  const start = (await readEvents(files.runDir)).find((event) => event.kind === 'object_start' && event.object_name === files.published.aux_id)
  const requestedAt = shifted(start.timestamp, 60_000), terminatedAt = shifted(requestedAt, 1000)
  await rm(record.output_path, { force: true })
  await installTerminationEvidence(files.runDir, record, { spawnedAt: start.timestamp, boundAt: shifted(start.timestamp, 1000), requestedAt, terminatedAt })
  const lifecycle = { runDir: files.runDir, observedAt: shifted(start.timestamp, 46 * 60_000), close: async () => ({ ok: true, gone: true }) }
  return { files, record, start, terminatedAt, lifecycle }
}
describe('exploration charter termination', () => {
  it('carries exact confirmed exploration termination authority without generation-two retry',
    async () => {
      const originalTmp = process.env.TMPDIR; process.env.TMPDIR = await realpath(tmpdir())
      const prepared = await prepareTerminalCommitFixture(); process.env.TMPDIR = originalTmp
      const { files, result: plannedResult } = prepared
      const [record] = await readStageDispatches(files.runDir, 'execution')
      const start = (await readEvents(files.runDir)).find((event) => event.kind === 'object_start' && event.object_name === files.published.aux_id)
      const requestedAt = shifted(start.timestamp, 46 * 60_000)
      const terminatedAt = shifted(requestedAt, 1000)
      const observedAt = shifted(terminatedAt, 1000)
      await rm(record.output_path, { force: true })
      await installTerminationEvidence(files.runDir, record, { spawnedAt: start.timestamp,
        boundAt: shifted(start.timestamp, 1000), requestedAt, terminatedAt })
      expect(record).toMatchObject({ auxiliary_subtype: 'exploration',
        exploration_pointer: { schema_version: 'qbt-exploration-commit/v1',
          aux_id: files.published.aux_id } })
      const crash = Object.assign(new Error('after synthetic output'), { code: 'TEST_SYNTHETIC_CRASH' })
      const commitAuxiliary = vi.fn(async () => {
        if (commitAuxiliary.mock.calls.length === 1) throw crash
        return { status: 'committed' }
      })
      const base = { runDir: files.runDir, observedAt,
        close: async () => ({ ok: true, gone: true }), commitAuxiliary }
      const run = () => advanceClassicDispatchLifecycle(base)
      const pointerPath = join(files.runDir, 'exploration', 'commits', `${files.published.aux_id}.json`)
      const pointer = JSON.parse(await readFile(pointerPath, 'utf8'))
      const corruptPointer = () => writeFile(pointerPath, canonicalLeanJson({ ...pointer, proposal_digest: 'f'.repeat(64) }))
      const restorePointer = () => writeFile(pointerPath, canonicalLeanJson(pointer))
      const captured = await advanceClassicDispatchLifecycle({ ...base, lifecyclePhase: 'capture' })
      const [intent] = captured.external_intents
      const receipt = { schema_version: 'qbt-recorded-lifecycle-receipt/v1',
        intent_id: intent.intent_id, identity: intent.identity,
        runtime_identity: intent.runtime_identity, closed: { ok: true, gone: true } }
      const forgedCaptured = { ...captured }
      Object.defineProperty(forgedCaptured, 'external_intents', { value: [{ ...intent,
        action: { kind: 'retry', nextGeneration: 2 } }] })
      await expect(advanceClassicDispatchLifecycle({ ...base, lifecyclePhase: 'finalize',
        capturedOutcome: forgedCaptured, receipts: [receipt] })).rejects.toMatchObject({
        code: 'EXPLORATION_LIFECYCLE_ACTION_INVALID' })
      await corruptPointer()
      await expect(advanceClassicDispatchLifecycle({ ...base, lifecyclePhase: 'finalize',
        capturedOutcome: captured, receipts: [receipt] })).rejects.toMatchObject({
        code: 'EXPLORATION_PUBLICATION_AUTHORITY_INVALID' })
      await restorePointer()
      await expect(run()).rejects.toBe(crash)
      const syntheticAfterCrash = JSON.parse(await readFile(record.output_path, 'utf8'))
      expect(syntheticAfterCrash).toMatchObject({ schema_version: 'qbt-auxiliary-result/v1',
        run_id: 'run-1', aux_id: files.published.aux_id, generation: 1,
        proposal_digest: files.auxiliary.proposal_digest,
        source_fingerprint: files.auxiliary.source_fingerprint,
        scope: files.auxiliary.scope, reset_epoch: files.auxiliary.reset_epoch,
        outcome: 'cancelled', started_at: start.timestamp, finished_at: terminatedAt,
        active_seconds: null, active_seconds_provenance: 'unavailable',
        usage: null, usage_provenance: 'unavailable', planned_credit: false,
        action_receipt_refs: plannedResult.action_receipt_refs })
      expect(syntheticAfterCrash.observations).toEqual([expect.objectContaining({
        kind: 'confirmed_termination', outcome: 'terminated', completed_at: terminatedAt,
      })])
      expect(syntheticAfterCrash.evidence_refs).toHaveLength(3)
      await corruptPointer()
      await expect(run()).rejects.toMatchObject({
        code: 'EXPLORATION_PUBLICATION_AUTHORITY_INVALID' })
      await restorePointer()
      const resumed = await run()
      expect(resumed).toMatchObject({ retries: [], exhausted: [files.published.aux_id] })
      expect(commitAuxiliary).toHaveBeenCalledTimes(2)
      await appendEvent(files.runDir, { kind: 'object_end', stage: 'execution',
        unit_kind: 'auxiliary', id: files.published.aux_id, object_name: files.published.aux_id,
        attempt: 1, status: 'cancelled', timestamp: terminatedAt })
      await corruptPointer()
      await expect(run()).rejects.toMatchObject({
        code: 'EXPLORATION_PUBLICATION_AUTHORITY_INVALID' })
      await restorePointer()
      const terminationReceipt = await readFile(record.termination_receipt_path, 'utf8')
      await writeFile(record.termination_receipt_path, '{}')
      await expect(run()).resolves.toMatchObject({ exhausted: [],
        termination_required: [expect.objectContaining({ status: 'termination_required' })] })
      await writeFile(record.termination_receipt_path, terminationReceipt)
      const events = await readEvents(files.runDir)
      expect(events.some((event) => event.object_name === files.published.aux_id
        && event.attempt === 2)).toBe(false)
      expect((await readStageDispatches(files.runDir, 'execution')).some((row) => (
        row.unit_id === files.published.aux_id && row.generation === 2))).toBe(false)
    })
  it('commits confined termination snapshots through the real auxiliary commit', async () => {
    const { files, record, lifecycle } = await realTerminationFixture()
    const outcome = await advanceClassicDispatchLifecycle(lifecycle)
    expect(outcome).toMatchObject({ retries: [], exhausted: [files.published.aux_id] })
    const result = JSON.parse(await readFile(record.output_path, 'utf8'))
    const prefix = `auxiliary/${files.published.aux_id}/attempts/1/evidence/termination/`
    expect(result.evidence_refs).toEqual([
      `${prefix}runtime-binding.json`, `${prefix}termination-request.json`,
      `${prefix}termination-receipt.json`,
    ])
    await Promise.all(result.evidence_refs.map((ref) => readFile(join(files.runDir, ref))))
    await expect(readActionBudget(files.runDir, files.published.aux_id, 1))
      .resolves.toMatchObject({ status: 'settled', spent_seconds: 300, refunded_seconds: 0 })
  })
  it('replays settled cancelled exploration terminal stage without retry or duplicate charge', async () => {
    const { files, record, lifecycle } = await realTerminationFixture()
    await advanceClassicDispatchLifecycle(lifecycle)
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets',
      `${files.published.aux_id}-1.json`)
    const settledBytes = await readFile(budgetPath, 'utf8')
    for (let restart = 0; restart < 2; restart += 1) {
      await expect(advanceClassicDispatchLifecycle(lifecycle)).resolves.toMatchObject({
        retries: [], exhausted: [files.published.aux_id] })
      expect(await readFile(budgetPath, 'utf8')).toBe(settledBytes)
    }
    const receiptBytes = await readFile(record.termination_receipt_path, 'utf8')
    await rm(record.termination_receipt_path)
    await expect(advanceClassicDispatchLifecycle(lifecycle)).rejects.toMatchObject({
      code: 'EXPLORATION_PUBLICATION_AUTHORITY_INVALID' })
    await writeFile(record.termination_receipt_path, receiptBytes)
    const pointerPath = join(files.runDir, 'exploration', 'commits', `${files.published.aux_id}.json`)
    const pointerBytes = await readFile(pointerPath, 'utf8')
    await writeFile(pointerPath, '{}')
    await expect(advanceClassicDispatchLifecycle(lifecycle)).rejects.toMatchObject({
      code: 'EXPLORATION_PUBLICATION_AUTHORITY_INVALID' })
    await writeFile(pointerPath, pointerBytes)
    expect((await readEvents(files.runDir)).some((event) => event.object_name
      === files.published.aux_id && event.attempt === 2)).toBe(false)
  })
  it('resumes exact cancelled terminal commit after receipt before releasing pending stage', async () => {
    for (const boundary of ['receipt', 'journal']) {
      const { files, lifecycle } = await realTerminationFixture()
      let calls = 0
      const crash = Object.assign(new Error(`after ${boundary}`), { code: 'TEST_PENDING_CRASH' })
      const commitAuxiliary = async (input) => {
        calls += 1
        return commitAuxiliaryResult({ ...input, ...(calls !== 1 ? {}
          : boundary === 'receipt' ? { _afterTerminalReceipt: () => { throw crash } }
            : { publishDisposition: async () => { throw crash } }) })
      }
      const run = () => advanceClassicDispatchLifecycle({ ...lifecycle, commitAuxiliary })
      await expect(run()).rejects.toBe(crash)
      await expect(readActionBudget(files.runDir, files.published.aux_id, 1))
        .resolves.toMatchObject({ status: boundary === 'receipt' ? 'reserved' : 'settled' })
      await expect(run()).resolves.toMatchObject({ retries: [],
        exhausted: [files.published.aux_id] })
      expect(calls).toBe(2)
      const settledPath = join(files.runDir, 'exploration', 'action-budgets',
        `${files.published.aux_id}-1.json`)
      const settled = await readFile(settledPath, 'utf8')
      const journal = (await readFile(join(files.runDir, 'exploration',
        'risk_journal.jsonl'), 'utf8')).trim().split('\n')
      expect(journal).toHaveLength(1)
      for (let replay = 0; replay < 2; replay += 1) await expect(run()).resolves
        .toMatchObject({ retries: [], exhausted: [files.published.aux_id] })
      expect(await readFile(settledPath, 'utf8')).toBe(settled)
      expect((await readEvents(files.runDir)).some((event) => event.object_name
        === files.published.aux_id && event.attempt === 2)).toBe(false)
    }
  })
  it('replays settled normal terminal fallback into one charter journal record', async () => {
    for (const outcome of ['passed', 'failed', 'inconclusive']) {
      const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true }), { files } = prepared
      const [record] = await readStageDispatches(files.runDir, 'execution')
      await writeFile(record.output_path, canonicalLeanJson({ ...prepared.result, outcome }))
      const crash = Object.assign(new Error('after settlement'), { code: 'TEST_AFTER_SETTLEMENT' })
      let calls = 0
      const commitAuxiliary = (input) => { calls += 1; return commitAuxiliaryResult({ ...input,
        ...(calls === 1 ? { publishDisposition: async () => { throw crash } } : {}) }) }
      const run = () => advanceClassicDispatchLifecycle({ runDir: files.runDir, observedAt: new Date(Date.now() + 1000).toISOString(), commitAuxiliary })
      await expect(run()).rejects.toBe(crash)
      await expect(readActionBudget(files.runDir, files.published.aux_id, 1)).resolves.toMatchObject({ status: 'settled' })
      await expect(run()).resolves.toMatchObject({ retries: [], commits: [files.published.aux_id] })
      expect(calls).toBe(2)
      const journal = (await readFile(join(files.runDir, 'exploration', 'risk_journal.jsonl'), 'utf8')).trim().split('\n')
      expect(journal).toHaveLength(1)
      expect((await readEvents(files.runDir)).some((event) => event.object_name === files.published.aux_id && event.attempt === 2)).toBe(false)
    }
  })
})
