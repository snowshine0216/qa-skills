import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { input, setup, resolvedFix, supplied, observation, repoRoot } from './fixtures.mjs'

const invoke = args => spawnSync(process.execPath, ['skills/fix-confirmation/scripts/containment.mjs', ...args],
  { cwd: repoRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

test('fresh manual command saves source-bound containment and exact replay changes no public history', async () => {
  const { root } = setup(), path = join(root, 'input with spaces.json')
  writeFileSync(path, JSON.stringify({ input: input(), containment: supplied([await resolvedFix(1), await resolvedFix(2)]),
    observations: Object.fromEntries(input().checks.map(check => [check.id, observation(check)])) }))
  const result = invoke(['--input', path, '--fixture-root', root])
  expect(result.status, result.stderr).toBe(0)
  const card = JSON.parse(result.stdout)
  expect(card).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' }, containment: { fixes: [{ id: 'mstr-kiai/web-dossier#1' },
    { id: 'mstr-kiai/web-dossier#2' }] }, save: { verified: true } })
  const store = createEvidenceStore({ fixtureRoot: join(root, 'records') }), saved = await store.read(card.workId)
  expect(saved.snapshot.containment).toEqual(card.containment)
  const replay = invoke(['--input', path, '--fixture-root', root])
  expect(replay.status, replay.stderr).toBe(0)
  expect(JSON.parse(replay.stdout).save.replay).toBe(true)
  expect((await store.read(card.workId)).history).toEqual(saved.history)
}, 45000)

test('fresh-process continuation rereads the same saved work and pinned containment snapshot', async () => {
  const { root } = setup(), path = join(root, 'start.json')
  const observations = Object.fromEntries(input().checks.map(check => [check.id, observation(check)]))
  writeFileSync(path, JSON.stringify({ input: input(), containment: supplied([await resolvedFix(1)]), observations }))
  const started = invoke(['--input', path, '--fixture-root', root])
  expect(started.status, started.stderr).toBe(0)
  const first = JSON.parse(started.stdout), resumePath = join(root, 'resume.json')
  writeFileSync(resumePath, JSON.stringify({ input: { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'operator',
    sourceKey: 'fresh-continuation', resume: { workId: first.workId, revisionId: first.revisionId, digest: first.snapshotDigest } }, observations }))
  const resumed = invoke(['--input', resumePath, '--fixture-root', root])
  expect(resumed.status, resumed.stderr).toBe(0)
  expect(JSON.parse(resumed.stdout)).toMatchObject({ workId: first.workId, attemptCount: 2,
    containment: { sourceDigest: first.containment.sourceDigest }, containmentPersistence: 'saved' })
}, 45000)

test('manual command preserves usage, missing-adapter and adverse-execution exit semantics', () => {
  const { root } = setup(), path = join(root, 'contract.json')
  const usage = invoke(['--unknown'])
  expect(usage.status).toBe(1)
  expect(JSON.parse(usage.stdout).exitCode).toBe(1)
  writeFileSync(path, JSON.stringify({ input: input() }))
  const dependency = invoke(['--input', path, '--fixture-root', root])
  expect(dependency.status).toBe(2)
  writeFileSync(path, JSON.stringify({ input: input(), observations: { repro: { status: 'invalid' } } }))
  const execution = invoke(['--input', path, '--fixture-root', root])
  expect(execution.status).toBe(3)
  expect(JSON.parse(execution.stdout)).toMatchObject({ exitCode: 3, save: { verified: false } })
}, 65000)

test('a prototype-named required check with no supplied observation stays not-run in the public command', () => {
  const { root } = setup(), path = join(root, 'prototype-check.json'), request = input()
  request.checks[0] = { ...request.checks[0], id: 'constructor' }
  writeFileSync(path, JSON.stringify({ input: request, observations: { regression: observation(request.checks[1]) } }))
  const result = invoke(['--input', path, '--fixture-root', root])
  expect(result.status, result.stderr).toBe(0)
  const card = JSON.parse(result.stdout)
  expect(card).toMatchObject({ verdict: 'inconclusive', review: { state: 'pending' }, save: { verified: true } })
  expect(card.gaps).toContain('Check constructor: not-run')
})
