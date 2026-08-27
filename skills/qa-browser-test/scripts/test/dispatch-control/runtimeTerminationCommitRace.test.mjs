import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPreparedBatch } from '../../lib/batch/preparedBatch.mjs'
import { commitBatch } from '../../lib/batch/commitBatch.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { attemptResultPath, attemptScratchDir } from '../../lib/unit-commit/unitContainer.mjs'
import {
  publishRuntimeBinding, publishRuntimeTerminationRequest,
} from '../../lib/dispatch-control/runtimeTerminationAdapter.mjs'
import { commitRunStageUnit } from '../../lib/unit-commit/runStageCommitBoundary.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

describe('public termination request vs commit', () => {
  it('cannot publish a request inside an already-active commit boundary', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'request-commit-race-'))
    dirs.push(runDir)
    const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', 1)
    const scratchDir = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    mkdirSync(scratchDir, { recursive: true })
    writeFileSync(outputPath, JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1,
    }))
    const owner = join(runDir, 'owner')
    const record = buildPreparedBatch({
      runDir, laneMode: 'serial', sessionOwnerDir: owner,
      requests: [{
        unit_id: 'scenario-01', generation: 1, prompt: 'run it', output_path: outputPath,
        scratch_dir: scratchDir,
      }],
    })
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
    await appendEvent(runDir, {
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, timestamp: '2026-08-26T00:00:00.000Z',
    })
    const manifestPath = join(runDir, 'spawn_manifest.json')
    const manifestRequest = record.requests[0]
    writeFileSync(manifestPath, JSON.stringify({ requests: [manifestRequest] }))
    await publishRuntimeBinding({
      runDir, manifestPath, requestIndex: 0, identity: record.requests[0].dispatch_identity,
      runtime: 'codex', taskHandle: 'task-1',
      spawnedAt: '2026-08-26T00:00:00.000Z', boundAt: '2026-08-26T00:00:01.000Z',
    })
    const entered = deferred()
    const release = deferred()
    const committing = commitBatch({
      runDir, sessionOwnerDir: owner,
      commit: async () => { entered.resolve(); await release.promise },
    })
    await entered.promise
    let requestPublished = false
    const requesting = publishRuntimeTerminationRequest({
      runDir, identity: record.requests[0].dispatch_identity,
      requestedAt: '2026-08-26T00:45:00.000Z',
    }).then(() => { requestPublished = true })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(requestPublished).toBe(false)
    release.resolve()
    expect((await committing).outcomes[0].outcome).toBe('committed')
    await requesting
    expect(requestPublished).toBe(true)
  })

  it('cannot publish a request inside an already-active direct unit commit boundary', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'request-direct-commit-race-'))
    dirs.push(runDir)
    const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', 1)
    const scratchDir = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    mkdirSync(scratchDir, { recursive: true })
    writeFileSync(outputPath, JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1,
    }))
    const owner = join(runDir, 'owner')
    const record = buildPreparedBatch({
      runDir, laneMode: 'serial', sessionOwnerDir: owner,
      requests: [{
        unit_id: 'scenario-01', generation: 1, prompt: 'run it', output_path: outputPath,
        scratch_dir: scratchDir,
      }],
    })
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
    await appendEvent(runDir, {
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, output_path: outputPath, timestamp: '2026-08-26T00:00:00.000Z',
    })
    const manifestPath = join(runDir, 'spawn_manifest.json')
    const request = record.requests[0]
    writeFileSync(manifestPath, JSON.stringify({ requests: [request] }))
    await publishRuntimeBinding({
      runDir, manifestPath, requestIndex: 0, identity: request.dispatch_identity,
      runtime: 'codex', taskHandle: 'task-1',
      spawnedAt: '2026-08-26T00:00:00.000Z', boundAt: '2026-08-26T00:00:01.000Z',
    })
    const entered = deferred()
    const release = deferred()
    const committing = commitRunStageUnit({
      runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1, sessionOwnerDir: owner,
      commit: async () => { entered.resolve(); await release.promise },
    })
    await entered.promise
    let requestPublished = false
    const requesting = publishRuntimeTerminationRequest({
      runDir, identity: request.dispatch_identity,
      requestedAt: '2026-08-26T00:45:00.000Z',
    }).then(() => { requestPublished = true })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(requestPublished).toBe(false)
    release.resolve()
    await committing
    await requesting
    expect(requestPublished).toBe(true)
  })
})
