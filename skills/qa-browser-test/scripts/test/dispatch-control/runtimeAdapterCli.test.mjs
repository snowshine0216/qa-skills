import { mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { stampDispatchAttempt } from '../../lib/dispatch-control/dispatchRequestIdentity.mjs'
import {
  publishRuntimeBinding,
  publishRuntimeTerminationRequest,
  publishRuntimeTerminationReceipt,
} from '../../lib/dispatch-control/runtimeTerminationAdapter.mjs'

const iso = (second) => `2026-08-26T00:00:0${second}.000Z`
const RUNSTAGE = fileURLToPath(new URL('../../lib/pipeline/runStage.mjs', import.meta.url))

async function fixture() {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), 'qbt-runtime-adapter-'))
  const manifestPath = join(runDir, 'spawn_manifest_exec.json')
  const request = stampDispatchAttempt({
    dispatch: { agentName: 'qa-scenario-executor', args: { task: 'one task' } }, generation: 1,
  }, { kind: 'scenario', unitId: 'scenario-01', generation: 1 })
  await writeFile(manifestPath, JSON.stringify({ requests: [request] }))
  return { runDir, manifestPath, identity: request.dispatch_identity }
}

async function twoRequestFixture() {
  const first = await fixture()
  const second = stampDispatchAttempt({
    dispatch: { agentName: 'qa-scenario-executor', args: { task: 'second task' } }, generation: 1,
  }, { kind: 'scenario', unitId: 'scenario-02', generation: 1 })
  const firstRequest = JSON.parse(await readFile(first.manifestPath, 'utf8')).requests[0]
  await writeFile(first.manifestPath, JSON.stringify({ requests: [firstRequest, second] }))
  return { ...first, firstRequest, second }
}

describe('parent runtime termination adapter', () => {
  it('records a binding only after a supported runtime supplies a cancellable handle', async () => {
    const f = await fixture()
    await expect(publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'codex', taskHandle: '',
      spawnedAt: iso(1), boundAt: iso(2),
    }))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_REQUIRED' })
    await expect(publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'unknown', taskHandle: 'task-1',
      spawnedAt: iso(1), boundAt: iso(2),
    }))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })

    const result = await publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'codex', taskHandle: 'task-1',
      spawnedAt: iso(1), boundAt: iso(2),
    })
    expect(JSON.parse(await readFile(result.path, 'utf8'))).toMatchObject({
      dispatch_id: f.identity.dispatch_id, runtime: 'codex', task_handle: 'task-1',
    })
  })

  it('publishes an exact request then the parent termination receipt', async () => {
    const f = await fixture()
    await publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'codex', taskHandle: 'task-1',
      spawnedAt: iso(1), boundAt: iso(2),
    })
    const requested = await publishRuntimeTerminationRequest({
      runDir: f.runDir, identity: f.identity, requestedAt: iso(3),
    })
    const confirmed = await publishRuntimeTerminationReceipt({
      runDir: f.runDir, identity: f.identity, runtime: 'codex', taskHandle: 'task-1',
      outcome: 'terminated', terminatedAt: iso(4),
    })
    expect(requested.request.task_handle).toBe('task-1')
    expect(confirmed).toMatchObject({ confirmed: true, task_handle: 'task-1' })
  })

  it('routes the three parent adapter commands through the direct CLI', async () => {
    const f = await fixture()
    const identity = [
      '--kind', f.identity.kind, '--unit-id', f.identity.unit_id,
      '--attempt', String(f.identity.generation), '--dispatch-id', f.identity.dispatch_id,
      '--dispatch-digest', f.identity.dispatch_digest, '--request-digest', f.identity.request_digest,
    ]
    const provenance = ['--manifest-path', f.manifestPath, '--request-index', '0']
    const run = (args) => spawnSync(process.execPath, [RUNSTAGE, ...args], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    const missingIdentity = run(['record-runtime-binding', f.runDir, ...provenance,
      '--runtime', 'codex', '--task-handle', 'task-cli',
      '--spawned-at', iso(1), '--bound-at', iso(2)])
    const bound = run(['record-runtime-binding', f.runDir, ...identity, ...provenance,
      '--runtime', 'codex', '--task-handle', 'task-cli',
      '--spawned-at', iso(1), '--bound-at', iso(2)])
    const requested = run(['request-runtime-termination', f.runDir, ...identity,
      '--requested-at', iso(3)])
    const terminated = run(['record-runtime-termination', f.runDir, ...identity,
      '--runtime', 'codex', '--task-handle', 'task-cli',
      '--outcome', 'terminated', '--terminated-at', iso(4)])

    expect(missingIdentity.status).toBe(1)
    expect([bound.status, requested.status, terminated.status]).toEqual([0, 0, 0])
    expect(JSON.parse(terminated.stdout)).toMatchObject({ confirmed: true, task_handle: 'task-cli' })
  }, 85_000)

  it('fails closed when a mutable manifest index no longer holds the captured pre-spawn identity', async () => {
    const f = await twoRequestFixture()
    await writeFile(f.manifestPath, JSON.stringify({ requests: [f.second, f.firstRequest] }))
    await expect(publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'codex', taskHandle: 'task-A',
      spawnedAt: iso(1), boundAt: iso(2),
    })).rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('uses durable identity and binding after bind even if the manifest is narrowed away', async () => {
    const f = await twoRequestFixture()
    await publishRuntimeBinding({
      ...f, requestIndex: 0, runtime: 'codex', taskHandle: 'task-A',
      spawnedAt: iso(1), boundAt: iso(2),
    })
    await writeFile(f.manifestPath, JSON.stringify({ requests: [f.second] }))
    const requested = await publishRuntimeTerminationRequest({
      runDir: f.runDir, identity: f.identity, requestedAt: iso(3),
    })
    const receipt = await publishRuntimeTerminationReceipt({
      runDir: f.runDir, identity: f.identity, runtime: 'codex', taskHandle: 'task-A',
      outcome: 'terminated', terminatedAt: iso(4),
    })
    expect(requested.request.dispatch_id).toBe(f.identity.dispatch_id)
    expect(receipt.confirmed).toBe(true)
  })
})
