import { it, expect } from 'vitest'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { quiescenceState, commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { cli, json, mark, attemptPath } from './recoveryRetirementFixtures.mjs'
import { settledRecovery, changeJson, writeJson } from './policyQuiescenceFixtures.mjs'

async function expectHeld(f, auxiliary) {
  expect(await quiescenceState(f.runDir)).toContain(auxiliary.aux_id)
  const enabled = cli('set-exploration-admission', f.runDir, '--state', 'enabled')
  expect(enabled.status).toBe(1)
  expect(enabled.stderr).toContain('EXPLORATION_ADMISSION_NOT_QUIESCENT')
  await expect(commitExecutionPolicy({ runDir: f.runDir,
    policy: { ...f.policy, budgets: { exploration: 1, observation: 11 } },
    bindings: f.bindings, publicationSource: 'operator' }))
    .rejects.toMatchObject({ code: 'POLICY_ADOPTION_NOT_QUIESCENT' })
  const disabled = cli('disable-execution-policy', f.runDir)
  expect(disabled.status, disabled.stderr).toBe(0)
  expect(JSON.parse(disabled.stdout)).toMatchObject({ status: 'disabling',
    outstanding_actors: expect.arrayContaining([auxiliary.aux_id]) })
}

it('holds ordinary reservation with unsupported status at every public policy boundary', async () => {
  const f = await settledRecovery(false)
  try {
    await changeJson(attemptPath(f.runDir, f.current), { status: 'unknown' })
    await expectHeld(f, f.current)
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})

const malformed = [
  ['JSON null', () => null],
  ['array', () => []],
  ['scalar', () => 'invalid'],
  ['null status', row => ({ ...row, status: null })],
  ['unsupported status', row => ({ ...row, status: 'unknown' })],
  ['claimed terminal status', row => ({ ...row, status: 'passed' })],
  ['missing status', ({ status: _status, ...row }) => row],
  ['missing schema', ({ schema_version: _schema, ...row }) => row],
  ['wrong schema', row => ({ ...row, schema_version: 'other/v1' })],
  ['missing ID', ({ aux_id: _id, ...row }) => row],
  ['wrong ID', row => ({ ...row, aux_id: `aux-${'f'.repeat(64)}` })],
  ['missing generation', ({ generation: _generation, ...row }) => row],
  ['wrong generation', row => ({ ...row, generation: 99 })],
  ['missing deadline', ({ deadline: _deadline, ...row }) => row],
  ['invalid deadline', row => ({ ...row, deadline: 'unknown' })],
  ['missing output path', ({ output_path: _output, ...row }) => row],
  ['wrong output path', row => ({ ...row, output_path: '/other/result.json' })],
]

const cases = ['ordinary', 'retired', 'terminal'].flatMap(kind => (
  malformed.map(([label, malformedRow]) => [kind, label, malformedRow])
))
it.each(cases)('holds %s attempt with %s', async (kind, _label, malformedRow) => {
  const f = await settledRecovery(kind !== 'ordinary')
  try {
    const auxiliary = kind === 'retired' ? f.old : f.current
    const path = attemptPath(f.runDir, auxiliary)
    await writeJson(path, malformedRow(await json(path)))
    await expectHeld(f, auxiliary)
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})

it.each(['reserved', 'dispatched'])('holds real %s work at all public policy boundaries', async status => {
  const f = await settledRecovery(false)
  try {
    if (status === 'dispatched') expect(mark(f.runDir, f.current).status).toBe(0)
    await expectHeld(f, f.current)
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})

it('permits legacy policy transitions when auxiliary directories are absent', async () => {
  const f = await settledRecovery()
  try {
    await rm(join(f.runDir, 'auxiliary'), { recursive: true, force: true })
    expect(await quiescenceState(f.runDir)).toEqual([])
    const disabled = cli('disable-execution-policy', f.runDir)
    expect(disabled.status, disabled.stderr).toBe(0)
    expect(JSON.parse(disabled.stdout)).toEqual({ status: 'disabled' })
    await expect(commitExecutionPolicy({ runDir: f.runDir,
      policy: { ...f.policy, budgets: { exploration: 1, observation: 11 } },
      bindings: f.bindings, publicationSource: 'operator' })).resolves.toMatchObject({ status: 'committed' })
    const enabled = cli('set-exploration-admission', f.runDir, '--state', 'enabled')
    expect(enabled.status, enabled.stderr).toBe(0)
    expect(JSON.parse(enabled.stdout)).toMatchObject({ state: 'enabled' })
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})

it('holds truncated JSON without dropping its directory identity', async () => {
  const f = await settledRecovery()
  try {
    await writeFile(attemptPath(f.runDir, f.old), '{')
    await expectHeld(f, f.old)
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})
