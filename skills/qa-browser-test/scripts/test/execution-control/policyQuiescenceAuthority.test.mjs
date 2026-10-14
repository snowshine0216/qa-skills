import { it, expect } from 'vitest'
import { appendFile, mkdir, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { quiescenceState, commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { cli, json, mark, attemptPath, retirementPath } from './recoveryRetirementFixtures.mjs'
import { settledRecovery, changeJson, writeJson, manifestPath } from './policyQuiescenceFixtures.mjs'

const mutations = [
  ['missing receipt', f => unlink(retirementPath(f.runDir, f.old))],
  ['malformed receipt', f => writeFile(retirementPath(f.runDir, f.old), '{')],
  ['fake receipt', f => changeJson(retirementPath(f.runDir, f.old), { reason: 'terminal_actor' })],
  ['wrong attempt digest', f => changeJson(retirementPath(f.runDir, f.old), { attempt_sha256: 'forged' })],
  ['false absence', async f => {
    const receipt = await json(retirementPath(f.runDir, f.old))
    await changeJson(retirementPath(f.runDir, f.old), { absence: { ...receipt.absence, no_booking: false } })
  }],
  ['changed attempt', f => changeJson(attemptPath(f.runDir, f.old), { deadline: 'changed' })],
  ['changed manifest', f => changeJson(manifestPath(f.runDir, f.old), { reset_epoch: 'changed' })],
  ['changed successor', f => changeJson(manifestPath(f.runDir, f.current), { reset_epoch: 'changed' })],
  ['missing manifest', f => unlink(manifestPath(f.runDir, f.old))],
  ['late actor', f => changeJson(attemptPath(f.runDir, f.old), { status: 'dispatched', actor: { subagent: 'real' } })],
  ['late lease', f => changeJson(attemptPath(f.runDir, f.old), { lease_binding: { id: 'real' } })],
  ['late booking', async f => {
    const path = join(f.runDir, 'dispatch', 'stage_pool_requests.json')
    await writeJson(path, [...await json(path), { stage: 'execution', unit_kind: 'auxiliary',
      unit_id: f.old.aux_id, generation: f.old.generation }])
  }],
  ['late commit pointer', async f => {
    await mkdir(join(f.runDir, 'exploration', 'commits'), { recursive: true })
    await writeJson(join(f.runDir, 'exploration', 'commits', `${f.old.aux_id}.json`), {})
  }],
  ['uncertain booking authority', f => writeJson(join(f.runDir, 'dispatch', 'stage_pool_requests.json'), {})],
  ['misplaced reservation identity', async f => {
    const path = join(f.runDir, 'auxiliary', `aux-${'f'.repeat(64)}`, 'attempts', '1')
    await mkdir(path, { recursive: true })
    await writeJson(join(path, 'attempt.json'), await json(attemptPath(f.runDir, f.old)))
  }],
  ['uncertain runtime authority', async f => {
    const path = join(f.runDir, 'dispatch', 'runtime-bindings', 'auxiliary', f.old.aux_id)
    await mkdir(path, { recursive: true })
    await writeJson(join(path, '1.json'), {})
  }],
  ['real actor start', f => appendFile(join(f.runDir, 'events.jsonl'), JSON.stringify({
    kind: 'object_start', unit_kind: 'auxiliary', id: f.old.aux_id, object_name: f.old.aux_id,
    attempt: f.old.generation }) + '\n')],
]

it.each(mutations)('holds %s after otherwise-settled recovery', async (_label, mutate) => {
  const f = await settledRecovery()
  try {
    await mutate(f)
    expect(await quiescenceState(f.runDir)).toContain(f.old.aux_id)
    const enable = cli('set-exploration-admission', f.runDir, '--state', 'enabled')
    expect(enable.status).toBe(1)
    expect(enable.stderr).toContain('EXPLORATION_ADMISSION_NOT_QUIESCENT')
    await expect(commitExecutionPolicy({ runDir: f.runDir,
      policy: { ...f.policy, budgets: { exploration: 1, observation: 11 } },
      bindings: f.bindings, publicationSource: 'operator' }))
      .rejects.toMatchObject({ code: 'POLICY_ADOPTION_NOT_QUIESCENT' })
    const disabled = cli('disable-execution-policy', f.runDir)
    expect(disabled.status, disabled.stderr).toBe(0)
    expect(JSON.parse(disabled.stdout)).toMatchObject({ status: 'disabling', outstanding_actors: expect.arrayContaining([f.old.aux_id]) })
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})

it.each(['reserved', 'dispatched'])('holds ordinary %s work while excluding only exact retirement', async status => {
  const f = await settledRecovery(false)
  try {
    if (status === 'dispatched') expect(mark(f.runDir, f.current).status).toBe(0)
    expect(await quiescenceState(f.runDir)).toEqual([f.current.aux_id])
    const disabled = cli('disable-execution-policy', f.runDir)
    expect(disabled.status, disabled.stderr).toBe(0)
    expect(JSON.parse(disabled.stdout)).toEqual({ status: 'disabling', outstanding_actors: [f.current.aux_id] })
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})
