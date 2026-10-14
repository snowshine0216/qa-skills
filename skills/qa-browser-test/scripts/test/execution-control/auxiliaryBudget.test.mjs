import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { prepare, fixture, terminal, proposal, approvedProbe, attemptPath, receiptPath, read, json } from './auxiliaryAuthorityFixtures.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'

const changedProposal = () => proposal({ body: { ...approvedProbe, steps: ['Second diagnosis'] } })

describe('cumulative Stage1 auxiliary budget through public dispatch', () => {
  it('refuses a new generation after the tuple spent all 300 active seconds', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 300)
    await expect(prepare(runDir)).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('reserves at most the remaining 100 seconds after an exact 200-second terminal', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    const second = await prepare(runDir), attempt = await read(attemptPath(runDir, second))
    expect(second.generation).toBe(2)
    expect(attempt.budget_provenance.reserved_active_seconds).toBe(100)
    expect(Date.parse(attempt.deadline) - Date.now()).toBeLessThanOrEqual(100_000)
  })

  it('rejects claimed active time beyond the remaining reservation at public commit', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    const second = await prepare(runDir)
    await expect(terminal(runDir, second, 101)).rejects.toThrow('AUXILIARY_RESULT_INVALID')
  })

  it('holds refunds if the latest canonical usage publication differs despite an archived record', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    await json(join(runDir, 'auxiliary', first.aux_id, 'usage.json'), { duration_ms: 1 })
    await expect(prepare(runDir, changedProposal())).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('shares cumulative time and two controlled attempts across different auxiliary IDs', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    const second = await prepare(runDir, changedProposal())
    expect(second.aux_id).not.toBe(first.aux_id)
    expect(second.generation).toBe(2)
    expect((await read(attemptPath(runDir, second))).budget_provenance.reserved_active_seconds).toBe(100)
    await terminal(runDir, second, 100)
    await expect(prepare(runDir)).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it.each([
    { scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'G' } },
    { reset_epoch: 'epoch-2' }, { subtype: 'reprobe' },
  ])('keeps a distinct scope, epoch or subtype independent: %j', async (overrides) => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 300)
    const independent = await prepare(runDir, proposal(overrides))
    expect(independent.generation).toBe(1)
    expect((await read(attemptPath(runDir, independent))).budget_provenance.reserved_active_seconds).toBe(300)
  })

  it('holds a prepared reservation without a start, even after its deadline expires', async () => {
    const runDir = await fixture(), first = await prepare(runDir), path = attemptPath(runDir, first)
    const original = await read(path)
    await json(path, { ...original, deadline: new Date(Date.now() - 1000).toISOString() })
    const repeated = await prepare(runDir)
    expect(repeated.generation).toBe(1)
    expect((await read(path)).deadline).not.toBe(original.deadline)
    await expect(prepare(runDir, changedProposal())).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('serializes concurrent proposals so only one tuple reservation can be created', async () => {
    const runDir = await fixture()
    const outcomes = await Promise.allSettled([prepare(runDir), prepare(runDir, changedProposal())])
    expect(outcomes.filter((row) => row.status === 'fulfilled')).toHaveLength(1)
    expect(outcomes.filter((row) => row.status === 'rejected')).toHaveLength(1)
  })

  it('retains unknown active usage as the full reservation rather than refunding it', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, null)
    await expect(prepare(runDir)).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it.each(['receipt absent', 'receipt malformed', 'receipt digest', 'result altered', 'usage log absent',
    'usage log malformed', 'usage log duplicate', 'dispatch absent', 'dispatch altered', 'canonical absent'])
  ('holds the reservation when prior terminal authority is uncertain: %s', async (damage) => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    const receipt = receiptPath(runDir, first), log = join(runDir, 'control', 'auxiliary_usage.jsonl')
    const dispatches = join(runDir, 'dispatch', 'stage_pool_requests.json')
    if (damage === 'receipt absent') await rm(receipt)
    if (damage === 'receipt malformed') await writeFile(receipt, '{')
    if (damage === 'receipt digest') await json(receipt, { ...await read(receipt), canonical_result_sha256: '0'.repeat(64) })
    if (damage === 'result altered') await json(first.output_path, { ...await read(first.output_path), active_seconds: 1 })
    if (damage === 'usage log absent') await rm(log)
    if (damage === 'usage log malformed') await writeFile(log, '{')
    if (damage === 'usage log duplicate') await writeFile(log, (await readFile(log, 'utf8')).repeat(2))
    if (damage === 'dispatch absent') await json(dispatches, [])
    if (damage === 'dispatch altered') await json(dispatches, (await read(dispatches)).map((row) => (
      { ...row, dispatch_identity: { ...row.dispatch_identity, generation: 2 } })))
    if (damage === 'canonical absent') await rm(join(runDir, 'auxiliary', first.aux_id, 'result.json'))
    await expect(prepare(runDir, changedProposal())).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('does not refund an unvalidated raw usage row or terminal event', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    await rm(receiptPath(runDir, first))
    const attempt = await read(attemptPath(runDir, first)), { budget_settlement: _settled, ...pending } = attempt
    await json(attemptPath(runDir, first), pending)
    await expect(prepare(runDir, changedProposal())).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
    expect((await prepare(runDir)).generation).toBe(1)
  })

  it('does not treat matching malformed raw result and usage publications as a validated refund', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 200)
    const result = { ...await read(first.output_path), usage: { input_tokens: -1 } }
    await json(first.output_path, result)
    await json(join(runDir, 'auxiliary', first.aux_id, 'result.json'), result)
    await json(receiptPath(runDir, first), { ...await read(receiptPath(runDir, first)),
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) })
    const record = { schema_version: 'qbt-auxiliary-usage/v1', aux_id: first.aux_id,
      generation: 1, active_seconds: 200, usage: result.usage }
    await json(join(runDir, 'auxiliary', first.aux_id, 'attempts', '1', 'usage_record.json'), record)
    await json(join(runDir, 'auxiliary', first.aux_id, 'usage.json'), { ...result.usage, duration_ms: 200_000 })
    await writeFile(join(runDir, 'control', 'auxiliary_usage.jsonl'), `${JSON.stringify(record)}\n`)
    const { budget_settlement: _settled, ...pending } = await read(attemptPath(runDir, first))
    await json(attemptPath(runDir, first), pending)
    await expect(prepare(runDir, changedProposal())).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('settles once and preserves the remaining reservation through a real process restart',
    { timeout: NODE_TIMEOUT_MS + 5000 }, async () => {
      const runDir = await fixture(), first = await prepare(runDir)
      await terminal(runDir, first, 200)
      const settledBytes = await readFile(attemptPath(runDir, first), 'utf8')
      const second = await prepare(runDir), reservedBytes = await readFile(attemptPath(runDir, second), 'utf8')
      await commitAuxiliaryResult({ runDir, auxId: first.aux_id, generation: 1, resultFile: first.output_path })
      const inputPath = join(runDir, 'restart-input.json')
      await json(inputPath, proposal())
      const child = spawnSync(process.execPath, ['skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs',
        'prepare-auxiliary', runDir, '--auxiliary-file', inputPath], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(child.status, child.stderr).toBe(0)
      expect(JSON.parse(child.stdout).generation).toBe(2)
      expect(await readFile(attemptPath(runDir, first), 'utf8')).toBe(settledBytes)
      expect(await readFile(attemptPath(runDir, second), 'utf8')).toBe(reservedBytes)
    })

  it('stops after two exact attempts even when active spend is below 300 seconds', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    await terminal(runDir, first, 1)
    const second = await prepare(runDir)
    await terminal(runDir, second, 1)
    await expect(prepare(runDir)).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('uses the earliest overall deadline and refuses an already exhausted overall budget', async () => {
    const deadline = new Date(Date.now() + 20_000).toISOString()
    const runDir = await fixture({ run: { deadline: new Date(Date.now() + 60_000).toISOString() } })
    await json(join(runDir, 'task.json'), { budget_deadline: deadline })
    const prepared = await prepare(runDir)
    expect((await read(attemptPath(runDir, prepared))).deadline).toBe(deadline)
    const expired = await fixture({ run: { deadline: '2026-01-01T00:00:00.000Z' } })
    await expect(prepare(expired)).rejects.toThrow('AUXILIARY_BUDGET_EXHAUSTED')
  })

  it('honors a tightened overall deadline on an idempotent reservation replay', async () => {
    const runDir = await fixture(), first = await prepare(runDir)
    const deadline = new Date(Date.now() + 10_000).toISOString()
    await json(join(runDir, 'task.json'), { deadline })
    expect((await prepare(runDir)).generation).toBe(1)
    expect((await read(attemptPath(runDir, first))).deadline).toBe(deadline)
  })
})
