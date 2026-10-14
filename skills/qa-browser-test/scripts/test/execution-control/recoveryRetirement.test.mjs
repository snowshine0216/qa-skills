import { it, expect } from 'vitest'
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, json, attemptPath, retirementPath, mark, events } from './recoveryRetirementFixtures.mjs'
import { proveUncommittedAuxiliaryAbsence } from '../../lib/execution-control/auxiliaryVoidProof.mjs'
it('fresh public repair retires a strictly absent preparation without consuming a controlled attempt', async () => {
  const f = await fixture(), first = f.request()
  expect(first.status).toBe(0)
  const old = JSON.parse(first.stdout).auxiliary
  expect(Object.values(await proveUncommittedAuxiliaryAbsence(f.runDir, old.aux_id, old.generation))).toEqual([true, true, true, true])
  const successor = f.request()
  expect(successor.status, successor.stderr).toBe(0)
  const current = JSON.parse(successor.stdout).auxiliary
  expect(current.generation).toBe(1)
  expect(current.aux_id).not.toBe(old.aux_id)
  expect(await json(retirementPath(f.runDir, old))).toMatchObject({ schema_version: 'qbt-auxiliary-retirement/v1',
    aux_id: old.aux_id, generation: 1, reason: 'never_booked', successor_aux_id: current.aux_id })
  expect(await readFile(join(f.runDir, 'auxiliary', old.aux_id, 'attempts', '1', 'terminal_actor_receipt.json'), 'utf8').catch(e => e.code)).toBe('ENOENT')
  expect(mark(f.runDir, old).status).toBe(1)
  expect(mark(f.runDir, current).status).toBe(0)
  expect((await events(f.runDir)).filter(e => e.type === 'blocker_resolution_requested')).toHaveLength(2)
})
it('expired never-booked preparation can be retired and corrupted proof stays held', async () => {
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  await writeFile(attemptPath(f.runDir, old), JSON.stringify({ ...await json(attemptPath(f.runDir, old)), deadline: new Date(Date.now() - 1000).toISOString() }))
  expect(f.request().status).toBe(0)
  const bad = await fixture(), prior = JSON.parse(bad.request().stdout).auxiliary
  await writeFile(join(bad.runDir, 'dispatch', 'stage_pool_requests.json'), '{}')
  const held = bad.request()
  expect(held.status).toBe(1)
  expect(held.stderr).toContain('AUXILIARY_VOID_PROOF_INVALID')
  expect(await readFile(retirementPath(bad.runDir, prior), 'utf8').catch(e => e.code)).toBe('ENOENT')
})
it('crash after durable retirement replays without actor receipts or plan/journal mutation', async () => {
  const { recordBlockerResolutionCli } = await import('../../lib/execution-control/recoveryCli.mjs')
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  const frozenPath = join(f.runDir, 'auxiliary', old.aux_id, 'manifest.json')
  const frozen = await readFile(frozenPath, 'utf8'), reservation = await readFile(attemptPath(f.runDir, old), 'utf8')
  const plan = join(f.runDir, 'coverage_execution_manifest.json'), journal = join(f.runDir, 'coverage_v3_unit_journal.json')
  await writeFile(plan, '{"frozen":"plan"}'); await writeFile(journal, '{"frozen":"journal"}')
  await expect(recordBlockerResolutionCli({ runDir: f.runDir, blockerId: f.id, evidenceFile: f.evidence,
    _afterRetirement: () => { throw new Error('crash after retirement') } })).rejects.toThrow('crash after retirement')
  const receiptBytes = await readFile(retirementPath(f.runDir, old), 'utf8')
  const replay = f.request()
  expect(replay.status, replay.stderr).toBe(0)
  expect(await readFile(retirementPath(f.runDir, old), 'utf8')).toBe(receiptBytes)
  expect(await readFile(attemptPath(f.runDir, old), 'utf8')).toBe(reservation)
  expect(await readFile(frozenPath, 'utf8')).toBe(frozen)
  expect(await readFile(plan, 'utf8')).toBe('{"frozen":"plan"}')
  expect(await readFile(journal, 'utf8')).toBe('{"frozen":"journal"}')
  expect((await events(f.runDir)).filter(e => e.type === 'blocker_resolution_requested')).toHaveLength(2)
  await writeFile(retirementPath(f.runDir, old), JSON.stringify({ ...await json(retirementPath(f.runDir, old)), attempt_sha256: 'forged' }))
  expect(f.request().stderr).toContain('AUXILIARY_RETIREMENT_INVALID')
})
it('missing retirement authority fences both preparations instead of admitting overlapping actors', async () => {
  const { unlink } = await import('node:fs/promises')
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  const current = JSON.parse(f.request().stdout).auxiliary
  const receipt = await readFile(retirementPath(f.runDir, old), 'utf8')
  await unlink(retirementPath(f.runDir, old))
  expect(mark(f.runDir, old).status).toBe(1)
  expect(mark(f.runDir, current).status).toBe(1)
  await writeFile(retirementPath(f.runDir, old), receipt)
  expect(mark(f.runDir, current).status).toBe(0)
})
